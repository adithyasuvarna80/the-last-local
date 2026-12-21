// All dialogue, in natural Hinglish, taken from the design document (§6, §7.3, §8).
// Edit this file to rewrite lines; `fx` names are resolved by the director.
export type Speaker = 'AARAV' | 'ROHAN' | 'SANA' | 'KABIR' | 'MEERA' | 'PA ANNOUNCEMENT' | 'THE WATCHMAN';

export interface Line {
  s: Speaker;
  t: string;
  /** seconds on screen; defaults to a reading-speed estimate */
  d?: number;
  /** named sound/camera/story effect triggered as the line starts */
  fx?: string;
}

const L = (s: Speaker, t: string, d?: number, fx?: string): Line => ({ s, t, d, fx });

// ---- Scene 1 — The Night Journey
export const SCENE1: Line[] = [
  L('ROHAN', 'Bhai, Mumbai local mein travel karte karte life ke saare problems solve ho jaate hain.'),
  L('AARAV', 'Problems solve nahi hote, bas agle station tak postpone hote hain.'),
  L('SANA', 'Tum dono ko har cheez pe joke maarna zaroori hai kya?'),
  L('KABIR', 'Waise, ek cheez bataun? Is route pe ek jagah hai jiske baare mein log ajeeb stories bolte hain.'),
  L('ROHAN', 'Lo, shuru ho gaya. Kabir aur uski horror documentary.'),
  L('AARAV', 'Kya story hai?'),
  L('KABIR', 'Dahisar aur Mira Road ke beech ek purani building hai. Bahut saalon se band. Kuch log bolte hain raat ko uski windows mein light dikhti hai.', 5.2, 'ruinFlash'),
  L('SANA', 'Building mein light dikhi toh? Koi guard hoga, koi kaam karta hoga.'),
  L('KABIR', 'Raat ke gyarah baje? Us jagah pe?'),
  L('ROHAN', 'Bhoot ko bhi electricity bill bharna padta hoga.'),
  L('MEERA', 'Wahan koi nahi jaata. Aur jo gaya hai... woh uske baare mein baat nahi karta.', 4.2),
  L('AARAV', 'Meera, tumhe kaise pata?'),
  L('MEERA', 'Bas pata hai. Please, us jagah ke paas bhi mat jaana.', 4.0, 'meeraMotif'),
];

// ---- Scene 2 — The Unexpected Stop
export const SCENE2_PA: Line[] = [
  L('PA ANNOUNCEMENT', 'Attention passengers. Due to an overhead wire failure, train services are temporarily delayed. We regret the inconvenience.', 5.2, 'pa'),
  L('ROHAN', 'Perfect. Ab yahin ghar basa lete hain.'),
  L('SANA', 'Kitni der ka delay hai?'),
  L('KABIR', 'Announcement mein thirty minutes bola na?'),
  L('AARAV', 'At least bata toh diya. Network bhi gaya kya?'),
];
export const SCENE2_WINDOW: Line[] = [
  L('AARAV', 'Guys... look.'),
  L('KABIR', "That's the building. Wahi wali."),
  L('ROHAN', 'Yeh? Isse toh renovation ki zaroorat hai, ghost ki nahi.'),
  L('MEERA', 'Humein yahan nahi rukna chahiye.', 3.6),
];

// ---- Scene 3 — The Decision
export const SCENE3_A: Line[] = [
  L('SANA', 'Good call. Wait karte hain.'),
  L('KABIR', 'Arre, door se toh dekh hi sakte hain na? Kam se kam...'),
];
export const SCENE3_B: Line[] = [
  L('AARAV', 'Bas thoda sa dekh ke wapas aa jaayenge. Koi andar nahi jaayega.'),
  L('ROHAN', 'Thoda sa. Haan. Bilkul.'),
  L('SANA', "Tum log 'thoda sa' bolke hamesha problem mein padte ho."),
  L('KABIR', 'Main keh raha hoon, yeh chance dobara nahi milega.'),
];
export const SCENE3_C: Line[] = [
  L('AARAV', 'Meera, tum bolo. Tumhe kya pata hai?'),
  L('MEERA', 'Tum samajh nahi rahe. Wahan jo hai, woh tumhe dekh raha hai.', 4.4),
  L('KABIR', 'Main keh raha hoon, yeh chance dobara nahi milega.'),
];
export const SCENE3_END: Line[] = [
  L('KABIR', 'Wait... upar wali window mein light dekhi? Chalo, sirf bahar se dekhte hain!', 4.4, 'strangeSound'),
];

// ---- Scene 4 — The Muddy Clearing and Arched Entrance
export const SCENE4: Line[] = [
  L('ROHAN', 'Bhai, andar sach mein jaana hai? Bahar se hi kaafi creepy hai.'),
  L('AARAV', 'Bas entrance tak. Phir decide karenge.'),
  L('KABIR', 'Window frames dekho... lagta hai andar sab kuch waise ka waisa pada hai.'),
  L('SANA', 'Mujhe yeh jagah bilkul pasand nahi aa rahi.'),
  L('MEERA', 'Agar andar gaye, toh awaaz sunke upar mat jaana.', 4.0, 'whisperCue'),
  L('AARAV', 'Kaisi awaaz?'),
];

// ---- Scene 5 — Inside the Building
export const SCENE5: Line[] = [
  L('ROHAN', 'Okay... abhi bhi time hai wapas jaane ka.'),
  L('KABIR', 'Tu hi toh sabse pehle adventure bol raha tha.'),
  L('ROHAN', 'Maine adventure bola tha, haunted property inspection nahi.'),
  L('SANA', 'Shhh. Suno.', 2.4, 'ticking'),
  L('AARAV', 'Sab saath mein rehna. Koi akela nahi jaayega.'),
];
export const SCENE5_MEERA: Line[] = [
  L('MEERA', 'Yahan pehle bhi log aaye the.', 3.2),
  L('AARAV', 'Kaun log?'),
  L('MEERA', 'Mujhe yaad nahi... sab kuch yaad nahi aata.', 4.0),
];

// ---- Scene 6 — The Knocking Above
export const SCENE6_A: Line[] = [
  L('SANA', 'Guys... upar koi hai.', 3.0),
  L('KABIR', 'Ho sakta hai koi caretaker ho.'),
  L('ROHAN', 'Caretaker? Is building mein? Raat ke gyarah baje?'),
  L('AARAV', 'Kabir, torch upar maar.', 2.8, 'torchUp'),
];
export const SCENE6_B: Line[] = [
  L('ROHAN', 'Maine kuch dekha. Please bolo tum sabne bhi dekha.', 3.8),
  L('MEERA', 'Uske peeche mat jaana. Woh chahta hai ki hum alag ho jaayein.', 4.4),
  L('AARAV', 'Meera, tumhe uske baare mein kya pata hai?'),
  L('MEERA', 'Woh pehle awaaz deta hai. Phir naam leta hai.', 4.0, 'whisperName'),
];

// ---- Scene 7 — The Old Photograph
export const SCENE7: Line[] = [
  L('AARAV', 'Guys, idhar aao... yeh photo dekho.'),
  L('KABIR', 'Yeh building toh same hai. Lekin photo kitni purani hai?'),
  L('SANA', 'Is ladki ko dekho...'),
  L('ROHAN', 'Meera? Yeh tum jaisi kyun lag rahi hai?', 3.6),
  L('MEERA', 'Photo neeche rakho, Aarav.', 3.0),
  L('AARAV', 'Tum is jagah ko jaanti ho. Sach kya hai?'),
  L('MEERA', 'Main tumhe bachana chahti thi.', 3.4),
  L('SANA', 'Kis se bachana chahti thi?'),
  L('MEERA', 'Is building se. Aur us cheez se jo abhi bhi yahin hai.', 4.4),
];

// ---- Scene 8 — The Records Room Puzzle
export const SCENE8: Line[] = [
  L('KABIR', 'Yeh sab fifteen years purana hai. Aur time dekho — eleven thirty.'),
  L('SANA', 'Train eleven baje ruki thi. Phir aadhe ghante baad bell baji.'),
  L('AARAV', 'Toh humein bell aur clock ka connection samajhna hoga.'),
  L('MEERA', 'Bell mat bajana. Please. Is baar nahi.', 3.6),
  L('ROHAN', 'Is baar? Meera, tum kya chhupa rahi ho?'),
];
export const SANA_WRONG_TIME: Line[] = [L('SANA', 'Woh galat time tha... ticket, register aur photo phir se check karo. (Tab — journal)')];
export const BELL_RUNG_EARLY: Line[] = [
  L('THE WATCHMAN', 'Paanch... ab koi nahi jaayega.', 3.6, 'watchmanC'),
  L('MEERA', 'Nahi! Tumne bell baja di... ab hum use jawab nahi de sakte. Sunno mat!', 3.8),
];

// ---- Scene 9 — Meera's Memory
export const SCENE9: Line[] = [
  L('MEERA', 'Pandrah saal pehle... main aur mere chaar dost yahan aaye the.', 4.0),
  L('AARAV', 'Tum? Lekin tum toh humare saath train mein thi.'),
  L('MEERA', 'Main us raat bhi ek local se utri thi. Humne bhi socha tha bas thodi der dekh ke chale jaayenge.', 4.8),
  L('SANA', 'Phir kya hua?'),
  L('MEERA', 'Usne humare naam bulaye. Humne samjha koi watchman hai. Hum paanch alag ho gaye. Main bell ke paas reh gayi.', 5.4),
  L('KABIR', 'Tum wapas nahi gayi?'),
  L('MEERA', 'Meri body kabhi nahi mili. Par meri awaaz... yahin reh gayi.', 4.4),
  L('ROHAN', 'Toh tum...'),
  L('MEERA', 'Main Meera hoon. Lekin woh Meera nahi jo tumhare saath train mein baithi thi. Main us raat ki yaad hoon.', 5.4),
  L('MEERA', 'Woh paanch log chahta hai. Jab bell bajti hai, woh group ko count karta hai. Agar hum usse jawab dein, woh humein yahin rok lega.', 6.0),
];
export const SCENE9_TRUST: Line[] = [
  L('MEERA', 'Aarav... tumne mujh par bharosa kiya. Isliye bata rahi hoon — bell ko tod do, warna yeh raat phir se shuru hogi.', 5.4),
];

// ---- Scene 10 — The Watchman Calls
export const SCENE10: Line[] = [
  L('THE WATCHMAN', 'Tum paanchon... phir aa gaye? Aarav...', 4.0, 'watchmanL'),
  L('ROHAN', 'Aarav! Idhar! Jaldi!', 3.0, 'friendsCall'),
  L('SANA', 'Us awaaz ke peeche mat jaana! Rohan ki awaaz yahan se aa rahi hai!', 4.0),
  L('KABIR', 'Meera ne bola tha — woh naam lekar bulata hai!'),
  L('MEERA', 'Mere saath raho. Uski awaaz ko jawab mat dena.', 3.6),
];
export const LOOPED: Line[] = [
  L('SANA', 'Aarav! Tum wapas records room mein aa gaye! Hamari torch dekho — neeche, entrance ki taraf!', 4.6, 'friendsCall'),
];

// ---- Scene 11 — Final Choice
export const SCENE11: Line[] = [
  L('AARAV', 'Meera, chalo. Hum sab saath jaayenge.'),
  L('MEERA', 'Main bahar nahi aa sakti. Jab tak bell ki awaaz mujhe yahan baandhe rakhti hai, main is building se nahi nikal sakti.', 5.6),
  L('SANA', 'Toh hum kya karein?'),
  L('MEERA', 'Is baar faisla tumhara hai.', 3.4),
];

// ---- Hints (§7.3)
export const HINT_KABIR: Line[] = [L('KABIR', 'Register mein time likha tha. Ek baar phir check karte hain?')];
export const HINT_SANA: Line[] = [L('SANA', 'Ticket aur register dono ka time same incident se related lag raha hai.')];
export const HINT_AARAV: Line[] = [L('AARAV', '11:00 delay. 11:30 bell. Photograph warning. Clock ko 11:30 par set karna hai... bell ko chhuye bina.', 5.0)];
// extra exploration hints (not in the doc – added so first-time players are never stuck)
export const HINT_EXPLORE: Line[] = [L('SANA', 'Records room mein desk, table aur cabinet check karte hain. Kuch toh milega.')];
export const HINT_STAIRS: Line[] = [L('ROHAN', 'Upar jaana padega na? Seedhiyan wahan hain... west side pe.')];

// ---- Ending text
export const ENDINGS = {
  GOOD: {
    badge: 'GOOD ENDING', color: '#8fd19e', title: 'THE LAST TRAIN',
    desc: "Aarav breaks the brass bell. The echoing count cuts off mid-note. The building's lights go out one by one, but the exit remains visible. Meera smiles for the first time and tells Aarav to take the others home. Outside, early morning light reaches the railway line and a local passes in the distance. In the window reflection, Meera is no longer there.",
    quote: 'Some journeys end when we stop answering.',
  },
  BAD: {
    badge: 'BAD ENDING', color: '#d49b4b', title: 'FIVE AGAIN',
    desc: 'The four friends reach the waiting train and laugh with relief. Then the announcement repeats. The lights flicker. A fifth seat creaks.',
    quote: '"Agli baar... paanch poore hone chahiye."',
  },
  SECRET: {
    badge: 'SECRET ENDING', color: '#d64545', title: 'THE LAST LOCAL',
    desc: "Aarav answers the Watchman and rings the bell. Five sets of footsteps become ten, then many. Back in the 11:00 PM local, a new group of friends jokes by the window — while Aarav's voice, distant and distorted, whispers from outside the glass.",
    quote: 'The fifth voice.',
  },
} as const;

export const POST_CREDIT = '"Thank you for remembering me."  — written, newly visible, on the back of the faded photograph.';
