// The practice partner's two given situations and its checklist (private page only).
// Both situations are invented. They are not from any lesson or exercise.

export type Role = 'manager' | 'interviewer'

export interface Situation {
  id: Role
  /** The name in the list of choices. */
  menu: string
  role: Role
  listener: string
  said: string[]
  request: string
  facts: string[]
  /** The one true fact that goes against the request. */
  against: string
}

export const SITUATIONS: Situation[] = [
  {
    id: 'manager',
    menu: 'A manager',
    role: 'manager',
    listener: 'Mr. Varga owns a bicycle repair shop. You are Ines, one of the two mechanics.',
    said: ['"Saturday is our best day. I want to serve more people."', '"Nobody should work alone in the shop."'],
    request: 'Open the shop at 8:00 on Saturdays, and not at 9:00, from next month.',
    facts: [
      'In the last 8 Saturdays, 31 people came to the door before 9:00 and found it closed.',
      'The Saturday hours are now 9:00 to 15:00. With your request they would be 8:00 to 14:00. That is the same 6 hours, so there is no extra pay.',
      'You can start at 8:00. Karl, the other mechanic, can start only at 9:00 on Saturdays.',
      'You did not ask those 31 people why they came. You do not know how many wanted a repair or to buy something.',
    ],
    against: 'From 8:00 to 9:00 you would be alone in the shop, and Mr. Varga has said that nobody should work alone.',
  },
  {
    id: 'interviewer',
    menu: 'An interviewer',
    role: 'interviewer',
    listener: 'Mr. Hale runs a small tour company with 5 staff. You are at an interview for the job of booking coordinator.',
    said: ['"Every customer must get a written confirmation within one working day."', '"We have no time to train someone from nothing."'],
    request: 'Offer you the job, starting on 1 March, with a review after the first month.',
    facts: [
      'For 2 years you worked at the front desk of a language school. You made about 40 class bookings a week in a spreadsheet, and sent an email to confirm each one.',
      'Last year that was about 2,000 bookings. Your manager\'s records show that all but 4 got their confirmation on the same day. The other 4 got it on the next working day.',
      'When the school changed its booking program, you learned the new one in one week.',
      'You are free to start on 1 March.',
    ],
    against: 'You have never used Tripdesk, the booking system of Mr. Hale\'s company, and you do not know how long you would need to learn it.',
  },
]

/** What the checklist is built from. The same list is shown before the talk and used in the feedback prompt. */
export const PARTNER_CHECKLIST: string[] = [
  'My opening starts from something the listener said or holds, which I truly share, and it says what I ask.',
  'My first reason suits this listener.',
  'I tell the fact that goes against my request myself, before I am asked.',
  'I answer each question first, then give one fact.',
  'When the listener is partly right, I say exactly which part is right.',
  'When the facts do not say, I say "I don\'t know" and give a next step.',
  'My request is no larger than my facts support.',
]

/** The situation as one block of text, for the AI (always sent as a JSON string) and for Copy. */
export function situationText(s: Situation): string {
  return [
    `The listener: ${s.listener}`,
    `What the listener has said:\n${s.said.map((x) => `- ${x}`).join('\n')}`,
    `Your request: ${s.request}`,
    `Your facts:\n${s.facts.map((x) => `- ${x}`).join('\n')}`,
    `The fact that goes against your request: ${s.against}`,
  ].join('\n')
}

export const ROLE_LABEL: Record<Role, string> = { manager: 'a manager', interviewer: 'an interviewer' }

export const PARTNER_SCREEN_ID = 'practice-partner'
export const PARTNER_LABEL = 'Practice partner'

export const PARTNER_NOTE =
  'Claude plays the person. It is not a real manager or interviewer. Nothing here is saved, and a reload clears the talk. What you write goes to Claude each time you press Send, Try again, or Finish and get feedback. Use “Copy the talk” if you want to keep it.'
