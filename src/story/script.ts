// All dialogue, in natural Mumbai local Hinglish.
// `FxName` is checked at compile time against Director.fx().
export type Speaker = 'AARAV' | 'ROHAN' | 'SANA' | 'KABIR' | 'MEERA' | 'PA ANNOUNCEMENT' | 'THE WATCHMAN';

export type FxName =
  | 'ruinFlash'
  | 'meeraMotif'
  | 'pa'
  | 'strangeSound'
  | 'whisperCue'
  | 'ticking'
  | 'torchUp'
  | 'whisperName'
  | 'watchmanL'
  | 'watchmanC'
  | 'watchmanR'
  | 'friendsCall';

export interface Line {
  s: Speaker;
  t: string;
  /** seconds on screen; defaults to a reading-speed estimate */
  d?: number;
  /** named sound/camera/story effect triggered as the line starts */
  fx?: FxName;
}

const L = (s: Speaker, t: string, d?: number, fx?: FxName): Line => ({ s, t, d, fx });

// ---- Scene 1 — The Night Journey (natural banter + Meera reflection anomaly)
export const SCENE1: Line[] = [
  L('ROHAN', 'Bhai, 11 baje ka local... aur poora dabba khaali. Birthday dinner ke baad yeh hi best ride hai.'),
  L('AARAV', 'Bol toh raha tha fast milega. Ab Dahisar ke baad seedha Mira Road.'),
  L('SANA', 'Accha hai shaanti hai. Kal subah 8 baje submission bhi hai, yaad hai na?'),
  L('ROHAN', 'Sana yaar, raat ko deadline mat yaad dila.'),
  L('KABIR', 'Ek min — selfie lo na, group wali. Meera thoda aage aa!'),
  L('SANA', 'Wait... camera mein? Window mein dekh, Meera — teri reflection kahan hai?'),
  L('MEERA', 'Light pad rahi hogi shayad...', 3.2),
  L('AARAV', 'Arre, glass ganda hai, chal chhod. Vaise tu Dadar se chadhi thi ya Andheri se?', 3.8),
  L('MEERA', 'Mujhe... main yaheen baithi thi.', 3.4),
  L('KABIR', 'Waise, is stretch pe ek purani building aati hai. Dahisar aur Mira Road ke beech. Log bolte hain raat ko windows mein light jalti hai.', 5.4, 'ruinFlash'),
  L('SANA', 'Toh guard hoga. Koi raat ko kaam kar raha hoga.'),
  L('ROHAN', 'Gyarah baje? Us khandar mein? Bhoot ko bhi EMI bharna padta hai kya?'),
  L('MEERA', 'Wahan koi nahi rehta. Please... dekhna bhi mat uski taraf.', 4.2, 'meeraMotif'),
];

// ---- Scene 2 — The Unexpected Stop
export const SCENE2_PA: Line[] = [
  L('PA ANNOUNCEMENT', 'Attention passengers. Due to an overhead wire failure, train services are temporarily delayed. We regret the inconvenience.', 5.2, 'pa'),
  L('ROHAN', 'Arre yaar... ab yahan atak gaye. Chalo badhiya hai.'),
  L('SANA', 'Kitna time lagega? Network bhi zero aa raha hai.'),
  L('KABIR', 'Thirty minutes lagta hai. Dekho, emergency lights bhi dim ho gayi.'),
  L('AARAV', 'Haan... aur train poori dead silent hai.'),
];
export const SCENE2_WINDOW: Line[] = [
  L('AARAV', 'Guys... window se dekho.'),
  L('KABIR', 'Wahi building hai. Exact wahi.'),
  L('ROHAN', 'Bhai isko dekh ke toh mujhe chutti lene ka mann kar raha hai.'),
  L('MEERA', 'Humein yahan se nikalna chahiye... ya andar mat jaana.', 3.8),
];

// ---- Scene 3 — The Decision (active pull toward the building)
export const SCENE3_A: Line[] = [
  L('SANA', 'Sahi decision hai, Aarav. Yahin rukte hain.'),
  L('KABIR', 'Arre ruko — uss darwaze pe koi phone torch jala raha hai kya?'),
];
export const SCENE3_B: Line[] = [
  L('AARAV', 'Bas gate tak dekh ke aate hain. Koi andar nahi jaayega, promise.'),
  L('ROHAN', 'Tere "bas gate tak" pe mujhe bilkul bharosa nahi hai.'),
  L('SANA', 'Aarav, mat kar. Yeh place normal nahi lag rahi.'),
];
export const SCENE3_C: Line[] = [
  L('AARAV', 'Meera, seedha bolo. Tum itna ghabra kyun rahi ho?'),
  L('MEERA', 'Woh jagah yaad rakhti hai, Aarav... jab hum galti se utar jaate hain.', 4.6),
  L('SANA', 'Meera... tumhari aawaz kaamp rahi hai.'),
];
export const SCENE3_END: Line[] = [
  L('KABIR', 'Suno! Bahar se koi awaaz aayi — main neeche se dekh ke aata hoon!', 4.2, 'strangeSound'),
  L('ROHAN', 'Oye Kabir, ruk! Akela mat ja — chal Aarav, pakadte hain usko!'),
];

export const LEFT_BEHIND_WAIT: Line[] = [
  L('KABIR', 'Ek baar bahar dekh toh sakte hain. Itni der yahin baithe rahenge?'),
  L('AARAV', 'Nahi. Hum train mein hi rahenge.'),
];
export const LEFT_BEHIND_MISSING: Line[] = [
  L('AARAV', 'Meera kahan hai? Woh isi seat par thi.'),
  L('ROHAN', 'Meera? Kaun Meera?'),
  L('SANA', 'Aarav, hum chaar hi toh aaye the.'),
  L('KABIR', 'Mujhe us naam ka koi nahi pata.'),
];

// ---- Scene 4 — The Muddy Clearing and Arched Entrance
export const SCENE4: Line[] = [
  L('ROHAN', 'Kabir! Mil gaya toh thappad padega. Bhai, yeh jagah kitni sunsaan hai.'),
  L('KABIR', 'Sachi koi light thi upar wali window mein. Ab band ho gayi.'),
  L('SANA', 'Ab mil gaya na? Chalo wapas train pe.'),
  L('AARAV', 'Bas gate tak aa gaye hain. Ek nazar dekh ke wapas chalte hain.'),
  L('MEERA', 'Agar koi awaaz sunayi de... toh apna naam mat dena.', 4.2, 'whisperCue'),
  L('AARAV', 'Kya matlab?'),
];

// ---- Scene 5 — Inside the Building
export const SCENE5: Line[] = [
  L('ROHAN', 'Darwaza apne aap khul gaya... guys, abhi bhi time hai, nikalte hain.'),
  L('KABIR', 'Relax kar, hawa se khula hoga.'),
  L('ROHAN', 'Hawa se? Itna bhaari lakdi ka darwaza?'),
  L('SANA', 'Chup raho. Suno.', 2.4, 'ticking'),
  L('AARAV', 'Ticking? Ghadi toh kahin nahi hai...'),
];
export const SCENE5_SLAM: Line[] = [
  L('ROHAN', 'Kisne band kiya?', 2.4),
  L('KABIR', 'Maine nahi... sab toh andar hain.', 3.0),
  L('SANA', 'Saath rehna. Koi akela mat jaana.', 3.0),
];
export const SCENE5_MEERA: Line[] = [
  L('MEERA', 'Yahan pehle bhi log aaye the...', 3.2),
  L('AARAV', 'Kaun log? Kab?'),
  L('MEERA', 'Pura yaad nahi aata... bas itna, ki ek baar wapas nahi jaa paaye.', 4.2),
];

// ---- Scene 6 — The Knocking Above (Kabir triggers the echo)
export const SCENE6_A: Line[] = [
  L('SANA', 'Guys... upar se aaya?'),
  L('KABIR', 'Hello? Koi hai kya upar? Watchman?', 3.0),
  L('ROHAN', 'Kabir! Chup kar na! Kya bula raha hai?'),
  L('AARAV', 'Kabir, torch upar maar.', 2.8, 'torchUp'),
];
export const SCENE6_B: Line[] = [
  L('ROHAN', 'Bhai... wahan koi khada tha. Maine dekha — woh peeche gaya!', 4.0),
  L('MEERA', 'Upar mat dekho. Woh bas chahta hai ki hum bikhar jaayein.', 4.2),
  L('SANA', 'Meera, tumhe har cheez kaise pata hai?'),
  L('MEERA', 'Kyunki...', 2.8, 'whisperName'),
];

// ---- Scene 7 — The Old Photograph (emotional shock & denial)
export const SCENE7: Line[] = [
  L('AARAV', 'Guys... yeh photo dekho.'),
  L('KABIR', 'Yeh toh yahi building hai. Parchayi dekho — bahut purani photo hai.'),
  L('SANA', 'Is beech wali ladki ko dekho...'),
  L('ROHAN', 'Nahi... nahi bhai, yeh koi prank hai na? Meera?', 3.8),
  L('KABIR', 'Photoshop nahi hai yaar. Paper yellow ho chuka hai, ink fade hai...'),
  L('ROHAN', 'Main jaa raha hoon! Gate kyun band hai? Khul nahi raha!', 4.0),
  L('SANA', 'Rohan, shant ho! Meera... yeh date pandrah saal purani hai.', 4.2),
  L('MEERA', 'Photo neeche rakh do, Aarav. Main tum sabko yahan laana nahi chahti thi.', 4.4),
  L('AARAV', 'Toh sach bolo! Tum kaun ho?'),
  L('MEERA', 'Main khud samajhne ki koshish kar rahi hoon... par jab tak hum upar wala kamra nahi dekhte, koi nahi nikalega.', 5.0),
];

// ---- Scene 8 — The Records Room Puzzle (no instant answer spoil!)
export const SCENE8: Line[] = [
  L('KABIR', 'Yeh teeno cheezein ek hi raat ki hain... pandrah saal pehle.'),
  L('SANA', 'Ticket pe time hai, register mein power cut ka entry hai, aur photo ke peeche warning.'),
  L('AARAV', 'Upar kuch khula hai... sealed room ka latch.'),
  L('MEERA', 'Wahan ghadi hai. Aur bell bhi... please, bell ko mat chhuna.', 4.0),
  L('ROHAN', 'Mat chhuna? Toh upar kyun bhej rahi hai humein?'),
];
export const SANA_WRONG_TIME: Line[] = [
  L('SANA', 'Galat time tha... ticket aur register ka duration dobara jod ke dekho. (Tab — journal)'),
];
export const BELL_RUNG_EARLY: Line[] = [
  L('THE WATCHMAN', 'Paanch... ab koi nahi jaayega.', 3.6, 'watchmanC'),
  L('MEERA', 'Nahi! Tumne usko jawab de diya... ab woh humara naam gin raha hai!', 4.2),
];

// ---- Scene 9 — Meera's Memory (consistent rules + cracked bell foreshadowing)
export const SCENE9: Line[] = [
  L('MEERA', 'Pandrah saal pehle... mere chaar dost aur main, ek local se utre the.', 4.4),
  L('AARAV', 'Toh tum hamare saath train mein kaise...'),
  L('MEERA', 'Jab us raat power gayi aur bell baji, sab ghabra ke bhaag gaye. Maine apna naam suna... aur peeche mud ke jawab de diya.', 5.4),
  L('SANA', 'Isliye "chaar wapas aaye"? Sirf tum reh gayi?'),
  L('MEERA', 'Chaar bach gaye kyunki unhone jawab nahi diya. Par ginti adhoori reh gayi... toh yeh jagah phir se paanch dhoondti hai.', 5.6),
  L('KABIR', 'Aur photo ke peeche warning?'),
  L('MEERA', 'Woh mera hi likha hai... ya shaayad kisi ne subah wapas aake chhoda. Mujhe bas itna pata hai — yeh raat baar-baar chal rahi hai.', 5.4),
  L('MEERA', 'Bell uthao, Aarav. Par usko bajne mat dena.', 3.8),
];
export const SCENE9_TRUST: Line[] = [
  L('MEERA', 'Aarav... tumne train mein mujh par shak nahi kiya. Dhyan se dekho — is bell pe puraani daraar hai. Gate pe isko tod dena, taaki ginti phir kabhi poori na ho.', 6.0),
];

// ---- Scene 10 — The Watchman Calls
export const SCENE10: Line[] = [
  L('THE WATCHMAN', 'Tum paanchon... phir aa gaye? Aarav...', 4.0, 'watchmanL'),
  L('ROHAN', 'Aarav! Idhar! Jaldi!', 3.0, 'friendsCall'),
  L('SANA', 'Us taraf mat ja! Rohan ki asli aawaz yahan se aa rahi hai!', 4.0),
  L('KABIR', 'North side mat jaana — corridor phir ghuma dega!'),
  L('MEERA', 'Bas torch dekho. Uski aawaz ko jawab mat do.', 3.6),
];
export const SCENE10_SANA_TRUST: Line[] = [
  L('SANA', 'Aarav, meri sun! Jo aawaz tera naam itna dheere le rahi hai, woh fake hai — Rohan kabhi aise nahi bolta!', 4.6, 'friendsCall'),
];
export const LOOPED: Line[] = [
  L('SANA', 'Aarav! Tum wapas records room mein aa gaye! Seedha neeche, entrance pe hamari torch dekho!', 4.6, 'friendsCall'),
];

// ---- Scene 11 — Final Choice
export const SCENE11: Line[] = [
  L('AARAV', 'Meera, gate khula hai — chalo, saath nikalte hain.'),
  L('MEERA', 'Meri jagah yahin khatam hoti hai, Aarav. Jab tak yeh bell saabit hai, main bahar nahi aa sakti.', 5.4),
  L('SANA', 'Aur agar hum bhaag gaye?'),
  L('MEERA', 'Toh agla train phir rukega. Faisla tumhara hai.', 3.8),
];

// ---- Optional collectible reactions
export const OPT_NEWS_REACT: Line[] = [
  L('KABIR', 'Pandrah saal pehle? Same stretch... Dahisar aur Mira Road ke beech. Yeh rumor nahi tha.'),
];
export const OPT_CASSETTE_REACT: Line[] = [
  L('ROHAN', 'Ruk... us hassi ki aawaz... yaar woh hamare jaisi kyun lag rahi thi?'),
];
export const OPT_NOTE_REACT: Line[] = [
  L('MEERA', 'Mat ginne dena, Aarav. Bas mat ginne dena.', 3.6),
];

// ---- Good Ending dawn time-dilation sting
export const GOOD_DAWN_STING: Line[] = [
  L('MEERA', 'Ab sab theek hai... Aarav, baaki sabko ghar le jao.', 4.2),
  L('ROHAN', 'Ek minute... subah ho gayi? Mere phone pe 05:42 AM dikha raha hai. 47 missed calls...', 5.0),
];

// ---- Hints (§7.3)
export const HINT_KABIR: Line[] = [L('KABIR', 'Register mein power failure ke baad ka duration likha tha. Ek baar dobara check karte hain?')];
export const HINT_SANA: Line[] = [L('SANA', 'Train delay aur register entry dono jodke dekho — kitne minute baad bell baji thi?')];
export const HINT_AARAV: Line[] = [L('AARAV', '11:00 PM pe train ruki, aadhe ghante baad bell baji... 11:30. Aur bell chhuni nahi hai.', 5.0)];
export const HINT_EXPLORE: Line[] = [L('SANA', 'Records room mein desk, table aur cabinet check karte hain. Kuch toh milega.')];
export const HINT_STAIRS: Line[] = [L('ROHAN', 'Upar jaana padega na? Seedhiyan wahan hain... west side pe.')];

// ---- Ending text
export const ENDINGS = {
  GOOD: {
    badge: 'GOOD ENDING', color: '#8fd19e', title: 'THE LAST TRAIN',
    desc: "Aarav shatters the cracked brass bell. The echoing count cuts off mid-note. The building's lights go out one by one, leaving only the open entrance. Outside, pale dawn hits the tracks — phones jump from 11:00 PM to 05:42 AM. As the first morning local passes, Meera is gone from the glass reflection.",
    quote: 'Some journeys end when we stop answering.',
  },
  BAD: {
    badge: 'BAD ENDING', color: '#d49b4b', title: 'FIVE AGAIN',
    desc: 'The four friends run back to the waiting train and laugh with relief. Then the PA announcement repeats. The lights flicker. A fifth seat creaks beside them.',
    quote: '"Agli baar... paanch poore hone chahiye."',
  },
  SECRET: {
    badge: 'SECRET ENDING', color: '#d64545', title: 'THE LAST LOCAL',
    desc: "Aarav answers the Watchman and rings the bell. Five sets of footsteps become ten, then many. Back in the 11:00 PM local, a new group of friends jokes by the window — while Aarav's voice, distant and distorted, whispers from outside the glass.",
    quote: 'The fifth voice.',
  },
} as const;

export const POST_CREDIT = '"Thank you for remembering me."  — written, newly visible, on the back of the faded photograph.';
