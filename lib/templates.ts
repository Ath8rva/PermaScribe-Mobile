export interface SummaryTemplate {
  id: string;
  name: string;
  description: string;
  prompt: string;
  isCustom?: boolean;
}

export const BUILT_IN_TEMPLATES: SummaryTemplate[] = [
  {
    id: "general",
    name: "General Meeting",
    description: "Standard meeting summary with key points and action items",
    prompt: `Summarize this meeting transcript. Extract:
- A concise executive summary (2-3 sentences)
- A detailed point-by-point breakdown covering every topic, decision, and key detail
- All action items with assignees and deadlines when mentioned`,
  },
  {
    id: "standup",
    name: "Standup / Daily Sync",
    description: "Progress updates, blockers, and plans",
    prompt: `This is a daily standup/sync meeting. For each participant, extract:
- What they completed since last standup
- What they're working on today
- Any blockers or dependencies they mentioned
Also list any team-wide announcements or decisions.`,
  },
  {
    id: "sales",
    name: "Sales Call",
    description: "Objections, next steps, and deal status",
    prompt: `This is a sales call. Extract:
- Customer/prospect pain points and requirements mentioned
- Objections raised and how they were addressed
- Pricing or budget discussions
- Competitive mentions
- Agreed next steps and timeline
- Overall deal sentiment (positive/neutral/negative)
- Action items for both sides`,
  },
  {
    id: "interview",
    name: "Interview",
    description: "Candidate assessment and recommendation",
    prompt: `This is a job interview. Extract:
- Key questions asked and quality of candidate's responses
- Candidate's relevant experience and strengths
- Potential concerns or gaps identified
- Cultural fit observations
- Technical competency assessment
- Overall recommendation (strong hire / hire / maybe / no hire)
- Follow-up actions needed`,
  },
  {
    id: "one-on-one",
    name: "1-on-1",
    description: "Feedback, career growth, and follow-ups",
    prompt: `This is a 1-on-1 meeting. Extract:
- Topics discussed and key feedback shared (both directions)
- Career development or growth discussions
- Performance-related observations
- Personal concerns or wellbeing check-ins
- Agreed action items and follow-ups
- Items to revisit in the next 1-on-1`,
  },
  {
    id: "brainstorm",
    name: "Brainstorm",
    description: "Ideas generated, decisions, and parking lot",
    prompt: `This is a brainstorming session. Extract:
- All ideas proposed (even brief ones)
- Which ideas got the most positive reception
- Ideas that were refined or combined
- Decisions made about which ideas to pursue
- Parking lot items (ideas to explore later)
- Assigned owners for next steps on chosen ideas`,
  },
  {
    id: "board",
    name: "Board Meeting",
    description: "Strategic decisions, financials, and resolutions",
    prompt: `This is a board meeting. Extract:
- Agenda items discussed with key details
- Financial updates and metrics shared
- Strategic decisions and rationale
- Formal resolutions or votes taken
- Risk items raised
- Action items assigned to executives
- Items tabled for next meeting`,
  },
];

export function getTemplate(id: string): SummaryTemplate {
  return (
    BUILT_IN_TEMPLATES.find((t) => t.id === id) || BUILT_IN_TEMPLATES[0]
  );
}
