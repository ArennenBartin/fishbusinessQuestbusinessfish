// The empty tray sends Fish to the newly arrived Stir. His record survives a
// return to the desk; the physical struggle itself is retried in the garden.
// The scene follows the Drive GDD: Stir doesn't know where he is, who Fish is, or why a fish is
// asking him questions. Fish tries to break it gently and it comes out in fragments; Stir says
// "What?", then works it out himself. Somebody is waiting up for him, so he runs, and Fish holds
// on with his whole body. Fish learns his name, then reads him boxes off a form until the boxes
// are the problem, and puts the pencil away. Fish is nervous and kind here, not cold.
// Stir: a dreamer, a bartender on the hunt for the one true love, a listener who hears out any
// idea and riffs on it, and calls everybody dawg. After a nice date he took her back to his bar to
// turn off the lights; she waited outside, he went in, and the building went up. So he hears out
// Fish's fragments and riffs them all the way to the truth himself, and what he runs back to is
// her, on the curb, where he said he'd be one second. He'll be in the garden a long while.
import { say, type Line } from '../commute/content.ts'
import type { Readout, Reply, Touch } from './cases.ts'

export const STIR = 'garden:stir'
export const stirNote = 'Tell her I didn’t stand her up.'
export type StirState = { introduced: boolean; attempted: boolean; heard: boolean; filed: boolean }

export function readStir(saved?: Partial<StirState> | null): StirState {
  const filed = saved?.filed === true
  const heard = filed || saved?.heard === true
  const attempted = heard || saved?.attempted === true
  return { introduced: attempted || saved?.introduced === true, attempted, heard, filed }
}

const { fish } = say
const stir = (text: string): Line => ({ face: '', speaker: STIR, text })
const paper = (text: string): Line => ({ face: '', speaker: null, text })
const manager = (text: string): Line => ({ face: '', speaker: 'office:manager', text })

export function stirReport(s: StirState): Readout {
  return {
    title: s.heard ? 'Stir’s account' : s.introduced ? 'The garden arrival' : 'The empty in-tray',
    question: 'Who arrived in the garden? What does he remember?',
    known: [
      { text: s.introduced ? 'A bartender, by his own account. Somebody is waiting on him.' : 'The garden is off the guest corridor, through 703.', done: s.introduced },
      { text: s.heard ? 'His name is Stir. Last memory: going into his bar after a date to turn off the lights. Then the leaves.' : 'Hear his own account of his arrival.', done: s.heard },
    ],
    filing: s.filed ? 'Filed. Cause: the bar, probably. Both sides of the sheet.' : s.heard ? 'Bring Stir’s account back to the office.' : 'A name alone leaves the file incomplete.',
  }
}

export function gardenBrief(): Reply {
  return {
    changed: true,
    lines: [
      paper('*Fish tips the tray. Nothing slides out.*'),
      fish('Manager. My last one didn’t come through.'),
      manager('Garden called. There’s somebody down there who hasn’t got a file yet.'),
      fish('What do I call him?'),
      manager('You might ask him, Fish. Garden door says 703. Off the guest corridor.'),
      fish('And where do I put the answer?'),
      paper('*The Manager turns the empty tray right side up.*'),
    ],
  }
}

export function stirVisit(s: StirState, verb: Touch['verb']): Reply {
  if (verb === 'account' && s.heard && !s.filed) return {
    changed: false, lines: [paper('*Fish reads back through his notes.*'), ...stirTestimony()],
  }
  if (s.heard) return {
    changed: false,
    lines: s.filed
      ? [stir('Hey, dawg. Pull up some dirt. What you been thinking about?'), fish('I could sit a minute.')]
      : [stir('You get down the part about the curb?'), fish('Word for word. Then again, neater.'), stir('Okay. Take it upstairs, dawg.')],
  }
  const retry = s.attempted
  s.introduced = true
  s.attempted = true
  return {
    changed: true, startStir: true,
    lines: retry ? [
      stir('It’s all hallways out there. She’s on a curb somewhere and I’m doing hallways.'),
      fish('It’s me again. Fish.'),
      stir('The fish.'),
      stir('Don’t stand in front of me, dawg. I said one second.'),
    ] : [
      paper('*A man in a purple cap stands in the dirt, looking at the gate. There are leaves in his hair.*'),
      stir('Hey, dawg. Where is this?'),
      fish('The garden. Moon Tower. I’m Fish. Field accounting.'),
      stir('A fish in a suit. Okay. I’ve seen weirder at last call.'),
      stir('Why’s a fish got a clipboard on me, though?'),
      fish('For your file. You came in. Arrived. Recently. Your arrival. Which is.'),
      fish('On account of. Your. Well.'),
      stir('What?'),
      stir('No, hold on, I got you. Take your time. Arrived. Like I’m a delivery?'),
      fish('People come in through the garden. When they. After the.'),
      stir('After the what? Last call? Everybody shows up somewhere after last call...'),
      fish('Sorry. There is a nicer way to say this. I am not getting to it.'),
      stir('...'),
      paper('*He looks at his hands. Then up, at the leaves.*'),
      stir('Nah. Nah, dawg. I was just at my bar. I was turning off the lights.'),
      stir('She’s outside. She’s sitting on the curb. I told her one second.'),
      stir('I gotta go. I said one second.'),
    ],
  }
}

// These exchanges break up the struggle: Fish holds on and reads him the form, box by box, until
// the boxes are the problem. By the last one he has put his pencil away. The account proper is
// what Stir chooses to say afterward.
export function stirQuestion(index: number): Line[] {
  return [
    [fish('Name. For the. Name.'), stir('Dawg, let go of my sleeve!'), fish('I can’t. Sorry. Name.'), stir('...Stir. Everybody calls me Stir.'), fish('Stir.')],
    [fish('Last place you remember.'), stir('My bar. We had a date, dawg. A good one. She ordered the thing with the little umbrella.'), stir('After, I walked her past the bar to kill the lights. She said she’d wait on the curb.'), fish('Okay. That counts.')],
    [fish('And then. The box here says cause.'), stir('Stop reading me boxes!'), stir('I went in. Hand on the switch. Then it was bright, dawg. Real bright. For a light I was turning OFF.'), stir('Is there a box for that?'), fish('...'), paper('*Fish puts the pencil in his pocket.*'), fish('No more boxes.')],
  ][index] ?? []
}

// The struggle, tuned (sim.ts: struggleInput). Stir pulls one way, then another, harder and
// quicker with each box Fish reads him; Fish leans the other way. Pulled along too long, he
// wrenches free and runs for the gate again. After the last box he stops pulling, and what keeps
// him there is Fish easing off.
export const STRUGGLE = {
  // Per box (0 name, 1 last place, 2 cause): seconds between pulls, and how fast strain builds.
  // Tuned by simulation: reacting in about 0.4 s, it takes 12 s or so and he never gets away; at
  // 0.55 to 0.75 s he pulls free once or twice, and it still gets done.
  every: [1.4, 1.0, 0.75],
  strain: [0.7, 0.9, 1.1],
  grace: 0.25, // After a new pull, before strain starts: he leans that way first.
  fill: 2.2, // Seconds of good bracing per box.
  calm: 2, // Seconds of easing off, at the end, before he talks.
}
export const tensed = 'he tenses'

export function stirAccount(): Line[] {
  return [
    stir('Okay. You can let go. There’s nowhere to go, is there.'),
    paper('*Fish lets go. Stir pulls his sleeve straight. It’s all up under his arm.*'),
    ...stirTestimony(),
  ]
}

function stirTestimony(): Line[] {
  return [
    stir('She had her shoes off. Holding them. Said her feet hurt, but she’d dance anyway if I wanted.'),
    stir('All night I’m thinking, this could be it, dawg. The one. I think about that a lot. I’m a dreamer.'),
    stir('Then I opened my eyes here and thought it was morning. Leaves. That’s all. Leaves.'),
    fish('Between the switch and the leaves. Is there anything?'),
    stir('Bright. Then leaves. You can have those two things, Fish.'),
    fish('Then I put “unknown” in between. That’s allowed.'),
    stir('What do you put for somebody who might’ve been the one?'),
    fish('There isn’t a box for that.'),
    stir('There’s a whole back to that sheet.'),
    paper('*Fish turns the sheet over.*'),
    fish('Go ahead.'),
    stir(stirNote),
    paper('*Fish writes it down. Then he writes it again, neater.*'),
    stir('Guess I’m here a while. Come by sometime, dawg. You look like you got stuff. I’ll listen.'),
  ]
}

export function stirDesk(s: StirState): Reply {
  if (s.filed) return { changed: false, lines: [fish('Stir. Here. On file.')] }
  if (!s.heard) return {
    changed: false,
    lines: s.introduced
      ? [fish('The man in the garden. A bartender. He ran for the gate.'), fish('I still need to hear him out.')]
      : [fish('Guest corridor. Door 703. Ask who came in.')],
  }
  s.filed = true
  return { changed: true, se: 'Book1', lines: stirFilingLines() }
}

export function stirFilingLines(): Line[] {
  return [
    paper('*Fish lays the sheet on his desk.*'),
    fish('Stir. Bartender. After a date, he went back into his bar to turn off the lights. She waited on the curb.'),
    manager('And what happened to him, Fish?'),
    fish('He hit the switch and it was very bright. Then the leaves in the garden.'),
    fish('I think the bar went with him.'),
    paper('CAUSE: THE BAR, PROBABLY.'),
    manager('There’s writing on the back. Does that go in too?'),
    fish('He asked me to put it there.'),
    manager('...'),
    paper('*The Manager reads the back. He doesn’t cough.*'),
    paper('*He lifts the clip. Both sides go in the file.*'),
    { ...paper('*accounts logged*'), cue: 'stir-ending' },
  ]
}
