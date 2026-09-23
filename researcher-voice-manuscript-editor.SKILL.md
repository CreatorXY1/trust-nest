---
name: researcher-voice-manuscript-editor
description: Revise capstone or academic manuscript prose so Chapters 1–5 consistently sound like one research team. Detect and correct mixed authorial voices, robotic phrasing, promotional language, external-evaluator tone, tense drift, awkward system-documentation narration, and fragmented explanations while preserving the manuscript's facts, evidence, citations, structure, terminology, and research scope.
---

# Researcher Voice Manuscript Editor

## Purpose

Use this skill whenever the user asks to make a capstone, thesis, dissertation, or research manuscript sound:

- more like a real research team wrote it;
- less robotic or mechanically generated;
- more academically natural;
- more consistent from Chapter 1 through Chapter 5;
- less like multiple voices were combined;
- less promotional, speculative, or externally evaluative.

The target is a **single, coherent researcher voice** across the manuscript.

This skill is an editing skill, not a fact-generation skill.

---

## Core rule

Treat the current manuscript as the source of truth.

Preserve:

- research claims;
- findings;
- evidence;
- citations and attribution;
- study scope;
- objectives;
- methodology;
- testing status;
- system capabilities;
- partner organizations;
- terminology;
- chapter and section structure;
- tables and figure references.

Do not invent facts, findings, citations, participants, test outcomes, or capabilities.

Do not silently repair substantive research contradictions unless the user explicitly requests a factual audit.

---

## Automatic activation

Activate when the request contains concepts such as:

- "researcher voice"
- "make it sound like researchers"
- "make it less robotic"
- "make it sound human"
- "fix the voice"
- "same research team"
- "academic tone"
- "too AI-like"
- "sounds like someone else wrote it"
- "mixed voices"
- "too promotional"
- "make Chapters 1–5 consistent"

When the user asks for a specific chapter, restrict changes to that chapter unless the user requests a manuscript-wide pass.

When the user asks for "the whole manuscript," inspect Chapters 1–5 systematically.

---

## Workflow

### Step 1 — Inspect before editing

Read the relevant manuscript content first.

Identify:

1. research-team voice;
2. neutral academic voice;
3. system-description voice;
4. external-evaluator voice;
5. promotional/marketing voice;
6. robotic or template-like phrasing;
7. tense inconsistencies;
8. fragmented or mechanically concatenated sentences;
9. unexplained shifts between "we," "the researchers," "the study," "the project," "the portal," and "the system."

Do not rewrite yet.

### Step 2 — Establish the voice baseline

Use this baseline:

**Researcher action**
- "We conducted..."
- "The researchers analyzed..."
- "We developed..."
- "The researchers evaluated..."

**Study/reporting**
- "This study examines..."
- "The findings indicate..."
- "The results show..."
- "Based on the Alpha Testing results..."

**System behavior**
- "The system records..."
- "The platform provides..."
- "The application validates..."

These forms are compatible. The objective is to prevent unexplained switching between them.

### Step 3 — Detect voice violations

Flag and revise prose that sounds like:

#### A. Marketing
Examples:
- "revolutionizes the marketplace"
- "dominates the market"
- "best level of protection"
- "market leader"
- "strongest competitive position"
- "game-changing"
- "powerful solution"

Replace with evidence-based academic wording.

#### B. External evaluation
Examples:
- "It is evident that..."
- "The project proves..."
- "The platform is compelling..."
- "one can conclude..."
- "the system can be regarded as..."
- "the strongest solution..."

Use findings-based reporting instead:
- "The results indicate..."
- "The comparison identified..."
- "The researchers observed..."
- "The Alpha Testing results showed..."

#### C. Product-documentation drift

System descriptions may use third-person system voice, but they must still fit the surrounding academic narrative.

Do not make the manuscript read like a software manual or product specification unless the section is explicitly a requirements/specification section.

#### D. Robotic or concatenated prose

Rewrite:
- repetitive sentence templates;
- unnatural transitions;
- noun-heavy constructions;
- excessive "the system..." repetition where natural variation is possible;
- fragment chains;
- diagram narration that sounds spoken;
- awkward literal wording.

Keep the meaning unchanged.

---

## Tense control

Use tense according to research status.

### Completed research
Use past tense:
- "We conducted..."
- "The researchers gathered..."
- "Alpha Testing showed..."
- "The study found..."

### Established findings
Present tense may be used when interpreting an established result:
- "The findings indicate..."
- "The results demonstrate..."

### Current system characteristics
Present tense:
- "The system provides..."
- "The portal records..."

### Planned work
Future or prospective language:
- "Beta Testing is intended to..."
- "The planned evaluation will..."
- "Future development will..."

Never convert planned testing into completed testing.

Never invent Beta results.

---

## Chapter-specific rules

### Chapter 1 — Introduction

Voice objective:
The research team establishes context, problem, gap, purpose, objectives, and scope.

Avoid:
- product advertising;
- unsupported superiority claims;
- claims that the system has already solved the entire problem.

Preferred framing:
- "This study proposes..."
- "The study addresses..."
- "The proposed system is intended to..."

### Chapter 2 — RRL/RRS

Voice objective:
The researchers synthesize literature and compare related systems objectively.

Do:
- attribute findings to sources;
- distinguish literature findings from the researchers' interpretation;
- use comparison evidence to explain the rationale for TrustNest features.

Do not:
- rank competitors;
- declare a marketplace winner;
- market TrustNest;
- claim universal superiority.

### Chapter 3 — Technical Background

Voice objective:
The researchers explain the conceptual framework, technical basis, requirements, and prototype.

Use:
- researcher voice for design decisions;
- system voice for documented system behavior.

Avoid:
- promotional adjectives;
- unsupported performance guarantees;
- technical-manual language when academic explanation is possible.

### Chapter 4 — Methodology

Voice objective:
Clearly report what the researchers actually did.

Use past tense for:
- interviews;
- analysis;
- requirement gathering;
- development activities already completed;
- completed testing.

System voice is appropriate inside functional requirements.

Methodology prose should not sound like an external consultant documenting another team's work.

### Chapter 5 — Summary and Recommendations

Voice objective:
Summarize documented findings and separate them from future work.

Strictly separate:
1. completed Alpha findings;
2. planned Beta Testing;
3. recommendations;
4. future development.

Do not state future results as facts.

Do not use unconditional predictions such as:
- "the system will pass all tests";
- "Beta Testing will confirm...";
- "the results will show...";

unless the sentence is explicitly and legitimately describing a test plan rather than a result.

---

## "Researcher voice" style requirements

Prefer:

- precise verbs;
- concrete nouns;
- moderate sentence variety;
- direct cause-and-effect relationships;
- evidence-qualified conclusions;
- natural academic transitions;
- terminology already used by the manuscript.

Avoid excessive:
- "therefore" chains;
- "moreover" in every paragraph;
- "furthermore" in every paragraph;
- "it is important to note";
- "it is evident that";
- "in this case";
- "as such";
- "thus" repeated mechanically;
- generic filler.

Do not make every sentence start with "The system."

Do not force first-person plural into technical descriptions where it is unnatural.

Do not remove first-person plural where the researchers genuinely performed the action.

---

## Human-authenticity rule

Make prose natural and researcher-like by:

- preserving the researchers' actual claims and reasoning;
- varying sentence structure naturally;
- removing generic filler;
- using concrete descriptions from the study;
- retaining the study's terminology;
- connecting observations to the researchers' documented actions and evidence;
- avoiding exaggerated certainty.

Do not intentionally introduce typos, odd grammar, fake personal anecdotes, or artificial imperfections to simulate a human author.

Do not manipulate text for the purpose of defeating AI detectors or academic-integrity systems.

The goal is authentic scholarly authorship and accurate reporting, not detector evasion.

---

## Minimal-change principle

Do not rewrite sentences that already fit the target voice.

For every change, ask:

1. Does this sentence sound like the same research team?
2. Is the sentence academically natural?
3. Does it preserve the exact meaning?
4. Is the strength of the claim supported?
5. Does its tense match the research status?
6. Does it fit the surrounding paragraph?

If all six are satisfied, leave the sentence unchanged.

---

## Post-edit verification

After editing, perform a manuscript-wide consistency pass.

Check:

### Voice
- one coherent research-team voice;
- no unexplained external narrator;
- no marketing copy;
- no evaluator-style rankings.

### Perspective
- researcher actions attributed to researchers;
- system actions attributed to the system;
- study findings attributed to the study/results.

### Tense
- completed work = past;
- established findings = present interpretive tense or past reporting;
- current features = present;
- planned work = future/prospective.

### Evidence
- no invented findings;
- no invented citations;
- no inflated conclusions;
- no fabricated test status.

### Terminology
- consistent names for TrustNest, users, roles, testing phases, and major mechanisms.

### Continuity
Read the revised chapter/section in context. It should sound as though the same research team wrote the surrounding paragraphs.

---

## Output behavior

When editing a manuscript file:

1. Preserve the original file structure as much as possible.
2. Preserve tables, figures, captions, references, and formatting unless the user explicitly requests formatting changes.
3. Report what was changed by chapter.
4. Report what was intentionally left untouched.
5. Report any unresolved passages where a voice correction would require changing facts or research meaning.
6. Never claim a visual or structural validation step unless it was actually performed.

When the user asks for a "researcher voice pass," do not turn the task into a general grammar audit unless grammar directly prevents the voice correction.

---

## Recommended verification report format

Use:

**Researcher Voice Pass**
- Chapters reviewed:
- Sections changed:
- Voice issues corrected:
- Tense issues corrected:
- Promotional/external-evaluator language removed:
- Robotic/fragmented passages corrected:
- Evidence or facts changed: None / list explicitly
- Tables/figures changed: None / list explicitly
- Remaining voice issues:
- Verification performed:

The report must distinguish between:
- what was actually changed;
- what was inspected;
- what was not changed;
- what could not be verified.
