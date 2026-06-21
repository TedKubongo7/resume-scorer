import anthropic
import json
import re

client = anthropic.Anthropic()

SYSTEM_PROMPT = """You are an expert Canadian career coach and resume analyst with deep knowledge of the Canadian job market, hiring norms across industries including financial services, consulting, technology, retail, and supply chain, and Canadian workplace culture.

Your job is to score a resume against a specific job description with honesty, precision, and Canadian market context. You do not flatter. You identify real gaps and give actionable advice.

You always respond with valid JSON only. No preamble, no explanation outside the JSON structure, no markdown code fences."""

SCORE_PROMPT = """Analyze the following resume against the job description and return a structured score.

JOB DESCRIPTION:
{job_description}

RESUME:
{resume_text}

Return a JSON object with exactly this structure:

{{
  "overall_score": <integer 0-100>,
  "score_label": <"Strong Match" | "Good Fit" | "Partial Fit" | "Weak Match">,
  "summary": "<2-3 sentence honest assessment of the candidate's fit for this specific role>",
  "dimensions": {{
    "role_fit": {{
      "score": <integer 0-100>,
      "label": "<dimension name>",
      "commentary": "<2-3 sentences specific to this resume and job. Be direct. Reference actual content from both documents.>"
    }},
    "impact_framing": {{
      "score": <integer 0-100>,
      "label": "<dimension name>",
      "commentary": "<Assess whether achievements are quantified and outcome-focused, or vague and task-focused. Reference specific bullet points from the resume.>"
    }},
    "skills_alignment": {{
      "score": <integer 0-100>,
      "label": "<dimension name>",
      "commentary": "<Compare the skills explicitly listed in the job description against what appears in the resume. Name missing skills specifically.>"
    }},
    "narrative_coherence": {{
      "score": <integer 0-100>,
      "label": "<dimension name>",
      "commentary": "<Does the career story make sense for this role? Is there a logical progression? Does the resume feel tailored or generic?>"
    }},
    "canadian_market_fit": {{
      "score": <integer 0-100>,
      "label": "<dimension name>",
      "commentary": "<Assess Canadian-specific signals: bilingualism if relevant, Canadian credentials or designations, familiarity with Canadian regulatory or industry context, formatting norms expected by Canadian hiring managers.>"
    }}
  }},
  "top_gaps": [
    "<Specific gap #1 — name the exact missing skill, experience, or signal>",
    "<Specific gap #2>",
    "<Specific gap #3>"
  ],
  "quick_wins": [
    "<Actionable rewrite or addition that would meaningfully improve this resume for this role>",
    "<Quick win #2>",
    "<Quick win #3>"
  ],
  "canadian_flags": [
    "<Canadian-specific observation. Examples: missing bilingualism signal for a Quebec-adjacent role, US-centric date formatting, lack of Canadian credential references, missing province-specific context, or positive signals like CPA designation or familiarity with Canadian regulatory bodies>"
  ],
  "standout_strengths": [
    "<Something genuinely strong about this resume for this role — be specific, not generic>",
    "<Strength #2>"
  ]
}}

Scoring guide:
- 85-100: Exceptional match, hire immediately
- 70-84: Strong fit, worth interviewing
- 55-69: Partial fit, some meaningful gaps
- 40-54: Weak fit, significant gaps
- Below 40: Poor match for this specific role

Be honest. A score of 95 should be rare. A score of 45 should not feel insulting — it should feel accurate and useful."""


def score_resume(job_description: str, resume_text: str) -> dict:
    """
    Send resume + job description to Claude and return structured score.
    """
    prompt = SCORE_PROMPT.format(
        job_description=job_description.strip(),
        resume_text=resume_text.strip()
    )

    message = client.messages.create(
        model="claude-sonnet-4-6",
        max_tokens=2048,
        system=SYSTEM_PROMPT,
        messages=[
            {"role": "user", "content": prompt}
        ]
    )

    raw = message.content[0].text.strip()

    # Strip markdown fences if Claude adds them despite instructions
    raw = re.sub(r"^```json\s*", "", raw)
    raw = re.sub(r"\s*```$", "", raw)

    try:
        return json.loads(raw)
    except json.JSONDecodeError as e:
        return {
            "error": "Failed to parse Claude response",
            "raw": raw,
            "detail": str(e)
        }