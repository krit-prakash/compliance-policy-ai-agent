from fastapi import FastAPI, HTTPException, Depends, status
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from pydantic import BaseModel
from jose import JWTError, jwt
try:
    from langfuse.langchain import CallbackHandler
except ImportError:
    from langfuse.callback import CallbackHandler
from src.agent import app as agent_app
import src.auth as auth

api = FastAPI(title="Secure Compliance AI Agent API", version="2.0")
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="login")

# Fake DB for users (matches the frontend login)
FAKE_USERS_DB = {
    "acme_admin": {
        "username": "acme_admin",
        "tenant_id": "acme_corp",
        "hashed_password": auth.get_password_hash("acme_secret_123"),
    },
    "tenant_001_admin": {
        "username": "tenant_001_admin",
        "tenant_id": "tenant_001",
        "hashed_password": auth.get_password_hash("tenant_001_secret"),
    },
    "tenant_002_admin": {
        "username": "tenant_002_admin",
        "tenant_id": "tenant_002",
        "hashed_password": auth.get_password_hash("tenant_002_secret"),
    },
    "demo_admin": {
        "username": "demo_admin",
        "tenant_id": "tenant_demo",
        "hashed_password": auth.get_password_hash("demo_secret"),
    }
}

class ChatRequest(BaseModel):
    question: str

class ChatResponse(BaseModel):
    answer: str
    tenant_id: str
    status: str

@api.post("/login")
async def login(form_data: OAuth2PasswordRequestForm = Depends()):
    user = FAKE_USERS_DB.get(form_data.username)
    if not user or not auth.verify_password(form_data.password, user["hashed_password"]):
        raise HTTPException(status_code=400, detail="Incorrect username or password")
    
    access_token = auth.create_access_token(
        data={"sub": user["username"], "tenant_id": user["tenant_id"]}
    )
    return {"access_token": access_token, "token_type": "bearer"}

@api.post("/chat", response_model=ChatResponse)
async def chat(request: ChatRequest, token: str = Depends(oauth2_scheme)):
    try:
        # 1. Decode the JWT token to securely get the tenant_id
        payload = jwt.decode(token, auth.SECRET_KEY, algorithms=[auth.ALGORITHM])
        tenant_id: str = payload.get("tenant_id")
        if tenant_id is None:
            raise HTTPException(status_code=401, detail="Invalid token")
    except JWTError:
        raise HTTPException(status_code=401, detail="Invalid token")

    try:
        # 2. Initialize Langfuse Tracing
        langfuse_handler = CallbackHandler()

        inputs = {
            "question": request.question,
            "tenant_id": tenant_id,
            "retry_count": 0
        }
        
        final_answer = ""
        # 3. Run LangGraph with Langfuse callback
        for output in agent_app.stream(inputs, config={"callbacks": [langfuse_handler]}):
            for key, value in output.items():
                if "generation" in value:
                    final_answer = value["generation"]
                    
        if not final_answer:
            raise HTTPException(status_code=500, detail="Agent failed to generate an answer.")
            
        return ChatResponse(
            answer=final_answer,
            tenant_id=tenant_id,
            status="success"
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# --- SERVE THE FRONTEND UI ---

# Mount the static folder (css, js)
api.mount("/static", StaticFiles(directory="static"), name="static")

# Serve the index.html at the root URL
@api.get("/")
async def serve_ui():
    return FileResponse("static/index.html")