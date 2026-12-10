export const DEMO_STAGES = {
  recovered: "Recovered",
  handover: "Handover scheduled",
  review: "Campus review",
  verify: "Ownership questions",
  monitoring: "Monitoring",
  closed: "Match closed",
} as const;

export type DemoStage = keyof typeof DEMO_STAGES;

export interface DemoCase {
  id: string;
  name: string;
  category: string;
  location: string;
  stage: DemoStage;
  score: number;
  lost: string;
  found?: string;
  clue: string;
  outcome: string;
}

export const DEMO_CASES: DemoCase[] = [
  {
    id: "library-wallet", name: "Black leather bifold wallet", category: "Wallets", location: "Library reading room", stage: "recovered", score: 94.2,
    lost: "A black leather wallet went missing after an afternoon study session.",
    found: "A black leather wallet was handed to the library help desk the same day.",
    clue: "Multi-angle photo scan (96.2%), 31m proximity, and 2h delta. Hidden lining color & guitar pick verified by staff.",
    outcome: "The owner collected the wallet using a QR Digital Custody Pass. Both parties confirmed handover.",
  },
  {
    id: "lab-headphones", name: "Robotics lab headphones", category: "Electronics", location: "Robotics lab", stage: "recovered", score: 91.5,
    lost: "Wireless headphones in a navy case went missing after a robotics session.",
    found: "A navy headphone case was found under a lab workbench before closing.",
    clue: "Case color, lab building coordinates, and interior adapter details aligned.",
    outcome: "Lab supervisor verified the QR custody pass and closed the case.",
  },
  {
    id: "recreation-keys", name: "Recreation center keys", category: "Keys", location: "Recreation center", stage: "recovered", score: 89.0,
    lost: "A small set of keys went missing near the indoor courts.",
    found: "A key ring was handed to recreation staff after the final booking.",
    clue: "Time and venue aligned, and the owner described the unusual engraved tag.",
    outcome: "The recreation desk confirmed release, then the owner confirmed receipt.",
  },
  {
    id: "design-sketchbook", name: "Studio sketchbook", category: "Books", location: "Design studio", stage: "recovered", score: 88.4,
    lost: "A charcoal sketchbook went missing after the open studio.",
    found: "A matching unmarked book was found in the studio storage area.",
    clue: "Owner supplied a detail from an interior page checked against the recovered book.",
    outcome: "Both parties confirmed the handover at studio reception.",
  },
  {
    id: "union-bottle", name: "Steel water bottle", category: "Accessories", location: "Student union", stage: "handover", score: 86.1,
    lost: "A tall steel bottle was left near the student union cafe.",
    found: "A matching steel bottle was turned in to the union desk.",
    clue: "Owner described a dent and sticker mark underneath; staff approved the match.",
    outcome: "QR Custody Pass issued for Student Union desk pickup.",
  },
  {
    id: "campus-id", name: "Campus identity card", category: "ID Cards", location: "Main gate", stage: "handover", score: 90.0,
    lost: "A campus identity card went missing near the main gate.",
    found: "Gate staff received an identity card. Its photo and ID stay local and private.",
    clue: "Staff verified ownership privately without running cloud vision on ID cards.",
    outcome: "Pickup scheduled at campus security desk.",
  },
  {
    id: "astronomy-tripod", name: "Compact camera tripod", category: "Accessories", location: "Observatory", stage: "handover", score: 87.3,
    lost: "A compact tripod went missing after a campus astronomy event.",
    found: "Event staff received a folded tripod with a padded bag.",
    clue: "Bag texture and location matched; private accessory detail supported approval.",
    outcome: "Appointment scheduled with release code & QR pass.",
  },
  {
    id: "lecture-calculator", name: "Scientific calculator", category: "Electronics", location: "Lecture hall", stage: "handover", score: 85.8,
    lost: "A graphite calculator was misplaced at the front of a lecture hall.",
    found: "A calculator with a similar protective cover was turned in after class.",
    clue: "Owner described an engraving on the battery cover and staff approved it.",
    outcome: "Pickup arranged at the academic office.",
  },
  {
    id: "field-camera", name: "Compact field camera", category: "Electronics", location: "Sports pavilion", stage: "review", score: 81.4,
    lost: "A compact silver camera went missing during a sports event.",
    found: "A silver camera was recovered near the pavilion benches.",
    clue: "Photo and timing support a possible match. Ownership answers await staff review.",
    outcome: "Pending independent administrator inspection before pickup.",
  },
  {
    id: "bus-pass-case", name: "Transit pass holder", category: "ID Cards", location: "Shuttle stop", stage: "review", score: 78.2,
    lost: "A dark transit pass holder went missing near the shuttle stop.",
    found: "A pass holder was handed to campus security.",
    clue: "Finder supplied no private evidence, so LangGraph routed the case directly to staff.",
    outcome: "Staff reviewing physical item before authorization.",
  },
  {
    id: "music-hoodie", name: "Teal music society hoodie", category: "Clothing", location: "Music hall", stage: "review", score: 74.5,
    lost: "A teal hoodie was misplaced after rehearsal.",
    found: "A similar hoodie was found in the music hall changing area.",
    clue: "Claimant answer about an interior mark conflicted with finder evidence.",
    outcome: "Disputed-claim alert sent to Campus Admin; release paused.",
  },
  {
    id: "workshop-satchel", name: "Canvas workshop satchel", category: "Bags", location: "Makerspace", stage: "review", score: 82.0,
    lost: "A canvas satchel went missing during a crowded workshop.",
    found: "A canvas bag with similar straps was turned into the makerspace desk.",
    clue: "Owner submitted answers regarding inside pocket contents.",
    outcome: "Staff inspecting evidence; public browse keeps details private.",
  },
  {
    id: "cafeteria-watch", name: "Sports watch", category: "Accessories", location: "Cafeteria", stage: "verify", score: 79.1,
    lost: "A gray sports watch was misplaced during lunch.",
    found: "A gray watch was recovered near the cafeteria trays.",
    clue: "Timing and location support a possible match.",
    outcome: "Awaiting owner answers to hidden verification challenges.",
  },
  {
    id: "garden-umbrella", name: "Blue folding umbrella", category: "Accessories", location: "Courtyard", stage: "verify", score: 76.4,
    lost: "A navy folding umbrella was left at a courtyard table.",
    found: "A navy umbrella was collected after the rain.",
    clue: "Color, folding shape, and courtyard coordinates align.",
    outcome: "Owner invited to complete verification.",
  },
  {
    id: "turing-charger", name: "USB-C GaN charger", category: "Electronics", location: "Turing CS Hall", stage: "verify", score: 80.5,
    lost: "A white 100W USB-C charger with braided cable was left in Lab 204.",
    found: "Found a high-wattage charger near the power strip in Lab 204.",
    clue: "Synonym-aware matching linked 'GaN power brick' and '100W USB-C charger'.",
    outcome: "Verification question sent regarding cable wrap color.",
  },
  {
    id: "bio-labcoat", name: "Embroidered lab coat", category: "Clothing", location: "Medical Pavilion", stage: "verify", score: 75.9,
    lost: "White cotton lab coat left in corridor locker area.",
    found: "Found white lab coat with pocket pen set.",
    clue: "Same-campus proximity and 3h discovery window.",
    outcome: "Awaiting claimant verification on pocket contents.",
  },
  {
    id: "library-macbook", name: "Silver MacBook Pro 14", category: "Electronics", location: "Student Union", stage: "monitoring", score: 54.0,
    lost: "Space silver MacBook Pro in charcoal felt sleeve.",
    clue: "Active Auto-Hunt watchlist monitoring new Electronics submissions.",
    outcome: "No qualifying found match yet; real-time alert armed.",
  },
  {
    id: "chem-textbook", name: "Organic Chemistry 4th Ed", category: "Books", location: "Science Annex", stage: "monitoring", score: 48.0,
    lost: "Hardcover textbook with yellow sticky tabs.",
    clue: "Context agent keeps report under 14-day temporal sweep.",
    outcome: "Monitoring campus intake desks.",
  },
  {
    id: "bike-helmet", name: "Matte black cycling helmet", category: "Accessories", location: "West Rack", stage: "monitoring", score: 45.0,
    lost: "Cycling helmet left clipped near the West Bike Rack.",
    clue: "Visual descriptor indexed for reverse-image matching.",
    outcome: "Under active investigation.",
  },
  {
    id: "dorm-keyfob", name: "Residence hall RFID fob", category: "Keys", location: "North Quad", stage: "monitoring", score: 42.0,
    lost: "Gray RFID fob on a black carabiner.",
    clue: "High-priority access item flagged on watchlist.",
    outcome: "Monitoring campus security desk drops.",
  },
  {
    id: "art-portfolio", name: "A3 black portfolio case", category: "Bags", location: "Fine Arts Wing", stage: "closed", score: 62.3,
    lost: "Zippered A3 portfolio folder left after critique.",
    found: "Black folder found in Architecture Hall.",
    clue: "Owner inspected photo comparison and rejected match (different strap hardware).",
    outcome: "Match closed by owner; original lost report returned to Auto-Hunt.",
  },
  {
    id: "gym-duffel", name: "Olive gym duffel bag", category: "Bags", location: "Recreation Center", stage: "closed", score: 58.1,
    lost: "Olive green duffel bag left near locker bay B.",
    found: "Dark green sports bag found on outdoor track.",
    clue: "What-If weight simulation & relay chat confirmed different brand embroidery.",
    outcome: "Match rejected cleanly without exposing personal info.",
  },
  {
    id: "sunglasses-case", name: "Tortoise sunglasses", category: "Accessories", location: "Main Quad", stage: "closed", score: 60.2,
    lost: "Polarized sunglasses in brown hard case.",
    found: "Black frame glasses turned in at Commons.",
    clue: "Color histogram mismatch caught during visual review.",
    outcome: "Match closed; search continues.",
  },
  {
    id: "usb-drive", name: "Encrypted 128GB flash drive", category: "Electronics", location: "Library Print Lab", stage: "recovered", score: 93.0,
    lost: "Aluminum flash drive left plugged into print station 4.",
    found: "Found aluminum USB drive at print station 4.",
    clue: "Exact workstation location + 20-minute window.",
    outcome: "Recovered via Campus Security Desk with dual confirmation.",
  },
];
