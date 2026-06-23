from dotenv import load_dotenv
load_dotenv()

from fastapi import FastAPI, UploadFile, File, HTTPException, Request
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from pydantic import BaseModel
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.util import get_remote_address
from slowapi.errors import RateLimitExceeded
from scorer import score_resume
from parser import extract_text_from_pdf

limiter = Limiter(key_func=get_remote_address)
app = FastAPI()
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

app.mount("/static", StaticFiles(directory="static"), name="static")


class ScoreRequest(BaseModel):
    job_description: str
    resume_text: str


@app.get("/")
def root():
    return FileResponse("static/index.html")


@app.post("/score")
@limiter.limit("50/hour")
async def score(request: Request, body: ScoreRequest):
    if len(body.job_description.strip()) < 100:
        raise HTTPException(status_code=400, detail="Job description too short.")
    if len(body.resume_text.strip()) < 100:
        raise HTTPException(status_code=400, detail="Resume text too short.")

    result = score_resume(body.job_description, body.resume_text)

    if "error" in result:
        raise HTTPException(status_code=500, detail=result["error"])

    return result


@app.post("/parse-pdf")
@limiter.limit("5/hour")
async def parse_pdf(request: Request, file: UploadFile = File(...)):
    if not file.filename.endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF files are accepted.")

    contents = await file.read()

    if len(contents) > 5 * 1024 * 1024:  # 5MB cap
        raise HTTPException(status_code=400, detail="File too large. Max 5MB.")

    text = extract_text_from_pdf(contents)

    if len(text.strip()) < 50:
        raise HTTPException(status_code=400, detail="Could not extract text from this PDF.")

    return {"text": text}