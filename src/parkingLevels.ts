export type SimWeather = 'day' | 'sunset' | 'night' | 'snow';

export type VenueType =
  | 'roundabout_plaza'
  | 'rooftop_garage'
  | 'toll_customs'
  | 'ferry_ship'
  | 'alley_3point'
  | 'city_avenue'
  | 'service_wash'
  | 'indoor_warehouse'
  | 'quarry_hill'
  | 'airport_apron'
  | 'license_track'
  | 'port_trailer_hub'
  | 'overpass_bridge'
  | 'oil_refinery'
  | 'container_maze'
  | 'stadium_delivery'
  | 'mega_depot';

export interface ObstacleBox {
  x: number;
  z: number;
  y?: number;
  w: number;
  l: number;
  h: number;
  yaw?: number;
  kind:
    | 'container'
    | 'barrier'
    | 'trailer'
    | 'parked_truck'
    | 'parked_car'
    | 'bus'
    | 'fuel_pump'
    | 'excavator'
    | 'pillar'
    | 'fountain'
    | 'booth'
    | 'wall'
    | 'boulder'
    | 'invisible_collider';
  color?: number;
}

export interface SurfaceZone {
  x: number;
  z: number;
  w: number;
  l: number;
  yaw?: number; // Three.js rotation.y: local +Z runs along (sin(yaw), cos(yaw))
  yStart: number; // height at localZ = -l/2
  yEnd: number; // height at localZ = +l/2
  kind: 'concrete_ramp' | 'concrete_deck' | 'steel_gangway' | 'ship_deck' | 'dirt_ramp' | 'dirt_deck';
  guardrails?: boolean;
}

export interface MovingTrafficDef {
  kind: 'car' | 'bus' | 'truck' | 'forklift';
  color: number;
  mode: 'circle' | 'line';
  cx?: number;
  cz?: number;
  radius?: number;
  angularSpeed?: number; // rad/s
  phase?: number;
  x1?: number;
  z1?: number;
  x2?: number;
  z2?: number;
  speed?: number;
  y?: number;
  yieldToTrafficLight?: boolean;
}

export interface CheckpointDef {
  x: number;
  z: number;
  y?: number;
  radius: number;
  label: string;
  kind: 'weighbridge' | 'fuel' | 'wash' | 'loading' | 'waypoint';
  holdSeconds?: number;
}

export interface BoomGateDef {
  x: number;
  z: number;
  w: number;
  yaw?: number;
  opensAfterCheckpointIndex: number;
}

export interface HitchTrailerDef {
  x: number;
  z: number;
  yaw: number;
  width: number;
  length: number;
  color: number;
}

export interface ConePos {
  x: number;
  z: number;
  y?: number;
}

export interface ParkingBayDef {
  x: number;
  z: number;
  y?: number;
  yaw: number;
  width: number;
  length: number;
  requireReverse?: boolean;
  label: string;
}

export interface TruckSimLevel {
  id: number;
  code: string;
  name: string;
  venue: VenueType;
  venueLabel: string;
  difficulty: 'EASY' | 'MEDIUM' | 'HARD' | 'EXPERT';
  weather: SimWeather;
  parTime: number;
  reward: number;
  instruction: string;
  briefing: string;
  startPos: [number, number];
  startYaw: number;
  startY?: number;
  hasTrafficLight?: boolean;
  surfaces?: SurfaceZone[];
  movingTraffic?: MovingTrafficDef[];
  checkpoints?: CheckpointDef[];
  boomGate?: BoomGateDef;
  hitchTrailer?: HitchTrailerDef;
  targetBay: ParkingBayDef;
  cones: ConePos[];
  obstacles: ObstacleBox[];
}

export const TRUCK_SIM_LEVELS: TruckSimLevel[] = [
  // =========================================================================
  // JOB-01: CITY ROUNDABOUT & U-TURN ANGLED BAY
  // Drive around the 360° Rotary Fountain with live circulating AI traffic!
  // =========================================================================
  {
    id: 1,
    code: 'JOB-01',
    name: 'City Roundabout & U-Turn Park',
    venue: 'roundabout_plaza',
    venueLabel: 'CITY ROTARY CHOWK',
    difficulty: 'EASY',
    weather: 'day',
    parTime: 48,
    reward: 180,
    instruction: 'CIRCLE 270° AROUND THE ROUNDABOUT • YIELD TO TRAFFIC • PARK IN EXIT BAY',
    briefing: 'Enter the City Rotary Chowk, yield to circulating cars, sweep 270° around the central fountain monument, take the West Exit and align cleanly in the angled bay.',
    startPos: [4, -36],
    startYaw: 0,
    checkpoints: [
      { x: 16, z: 0, radius: 7.5, label: 'EAST ROTARY LANE', kind: 'waypoint', holdSeconds: 0 },
      { x: 0, z: 16, radius: 7.5, label: 'NORTH ROTARY EXIT', kind: 'waypoint', holdSeconds: 0 }
    ],
    movingTraffic: [
      { kind: 'car', color: 0xe63946, mode: 'circle', cx: 0, cz: 0, radius: 14.5, angularSpeed: 0.42, phase: 1.4 },
      { kind: 'bus', color: 0x1b6fe5, mode: 'circle', cx: 0, cz: 0, radius: 19.2, angularSpeed: 0.28, phase: 4.3 }
    ],
    targetBay: { x: -29, z: -9, yaw: -Math.PI * 0.75, width: 4.6, length: 9.0, label: 'ROTARY BAY 01' },
    cones: [
      { x: -10, z: -18 }, { x: -16, z: -12 }
    ],
    obstacles: [
      // Central Roundabout Fountain Island (circular collision footprint approximated as center monument)
      { x: 0, z: 0, w: 12.8, l: 12.8, h: 4.0, kind: 'fountain' },
      // Parked cars flanking the West Exit Bay
      { x: -34.5, z: -14.5, w: 2.2, l: 4.6, h: 1.6, yaw: -Math.PI * 0.75, kind: 'parked_car', color: 0x2a9d8f },
      { x: -23.5, z: -3.5, w: 2.2, l: 4.6, h: 1.6, yaw: -Math.PI * 0.75, kind: 'parked_car', color: 0xf4a261 },
      // South divider median blocking shortcut directly left
      { x: -2.2, z: -26, w: 1.6, l: 11.5, h: 1.0, kind: 'barrier' },
      // Cars parked on East avenue curb
      { x: 30, z: 11, w: 2.2, l: 4.6, h: 1.6, yaw: Math.PI / 2, kind: 'parked_car', color: 0x457b9d },
      { x: 30, z: -11, w: 2.2, l: 4.6, h: 1.6, yaw: Math.PI / 2, kind: 'parked_car', color: 0xe9c46a }
    ]
  },

  // =========================================================================
  // JOB-02: 2-FLOOR ROOFTOP PARKING RAMP
  // Climb a real 3D sloped concrete ramp onto the 2nd Floor Rooftop Deck!
  // =========================================================================
  {
    id: 2,
    code: 'JOB-02',
    name: '2-Floor Rooftop Parking Ramp',
    venue: 'rooftop_garage',
    venueLabel: 'SKYLINE PARKING DECK',
    difficulty: 'EASY',
    weather: 'sunset',
    parTime: 56,
    reward: 240,
    instruction: 'CLIMB THE 3D CONCRETE RAMP TO LEVEL 2 & PARK ON THE ROOFTOP DECK',
    briefing: 'Drive across the Ground Floor, climb the sloped Concrete Parking Ramp onto the 2nd Floor Deck (4.2m high!), swing 180° around and park cleanly on the rooftop.',
    startPos: [-22, -32],
    startYaw: 0,
    surfaces: [
      // Wide concrete ramp climbing from z=-16 (y=0) to z=+14 (y=4.2) at x=-22
      { x: -22, z: -1, w: 10.5, l: 30, yaw: 0, yStart: 0, yEnd: 4.2, kind: 'concrete_ramp', guardrails: true },
      // Upper Roof Landing Pad spanning x=-28..+24, z=+14..+36 at y=4.2
      { x: -2, z: 25, w: 52, l: 22, yaw: 0, yStart: 4.2, yEnd: 4.2, kind: 'concrete_deck', guardrails: true },
      // East Upper Rooftop Parking Wing spanning x=+4..+24, z=-18..+14 at y=4.2
      { x: 14, z: -2, w: 20, l: 32, yaw: 0, yStart: 4.2, yEnd: 4.2, kind: 'concrete_deck', guardrails: true }
    ],
    checkpoints: [
      { x: -22, z: 22, y: 4.2, radius: 7.0, label: 'LEVEL 2 ROOFTOP ENTRY', kind: 'waypoint', holdSeconds: 0 }
    ],
    targetBay: { x: 14, z: -8, y: 4.2, yaw: Math.PI, width: 4.6, length: 9.0, label: 'ROOFTOP VIP 02' },
    cones: [
      { x: -26.2, z: -18, y: 0 }, { x: -17.8, z: -18, y: 0 },
      { x: 10.5, z: 2, y: 4.2 }, { x: 17.5, z: 2, y: 4.2 }
    ],
    obstacles: [
      // Ground floor parked cars
      { x: -6, z: -28, y: 0, w: 2.2, l: 4.6, h: 1.6, kind: 'parked_car', color: 0x457b9d },
      { x: 2, z: -28, y: 0, w: 2.2, l: 4.6, h: 1.6, kind: 'parked_car', color: 0xe63946 },
      // Rooftop 2nd Floor parked vehicles flanking VIP Bay!
      { x: 7.2, z: -8, y: 4.2, w: 2.2, l: 4.6, h: 1.6, yaw: Math.PI, kind: 'parked_car', color: 0x2a9d8f },
      { x: 20.8, z: -8, y: 4.2, w: 2.7, l: 7.2, h: 3.1, yaw: Math.PI, kind: 'parked_truck', color: 0xe68a2e },
      { x: 0, z: 31, y: 4.2, w: 2.2, l: 4.6, h: 1.6, yaw: Math.PI / 2, kind: 'parked_car', color: 0xf4a261 },
      { x: 14, z: -16.5, y: 4.2, w: 15, l: 1.0, h: 1.1, kind: 'barrier' }
    ]
  },

  // =========================================================================
  // JOB-03: WEIGHBRIDGE SCALE & AUTOMATED BOOM GATE TOLL PLAZA
  // Stop on Weighbridge -> 2s Check -> Boom Gate Raises -> Customs Dock!
  // =========================================================================
  {
    id: 3,
    code: 'JOB-03',
    name: 'Weighbridge & Boom Gate Toll',
    venue: 'toll_customs',
    venueLabel: 'HIGHWAY CUSTOMS TOLL',
    difficulty: 'MEDIUM',
    weather: 'day',
    parTime: 58,
    reward: 270,
    instruction: 'STOP ON WEIGHBRIDGE SCALE TO OPEN BOOM GATE, THEN REVERSE INTO CUSTOMS DOCK',
    briefing: 'Mandatory Freight Inspection! Pull cleanly onto the steel Weighbridge Scale and hold for 1.5s until cleared (18.4T OK). The automated Boom Barrier will rise — clear the S-bend and reverse into Customs Bay 03.',
    startPos: [-14, -36],
    startYaw: 0,
    checkpoints: [
      { x: -14, z: -12, radius: 4.6, label: 'WEIGHBRIDGE SCALE (HOLD)', kind: 'weighbridge', holdSeconds: 1.5 }
    ],
    boomGate: {
      x: -14,
      z: -1.5,
      w: 8.6,
      yaw: 0,
      opensAfterCheckpointIndex: 0
    },
    targetBay: { x: 18, z: 22, yaw: Math.PI, width: 4.5, length: 9.0, requireReverse: true, label: 'CUSTOMS 03 (REV)' },
    cones: [
      { x: -18, z: -22 }, { x: -10, z: -22 },
      { x: 14.2, z: 13 }, { x: 21.8, z: 13 }
    ],
    obstacles: [
      // Toll Plaza concrete booths flanking lanes
      { x: -22.5, z: -6, w: 3.4, l: 12, h: 3.6, kind: 'booth' },
      { x: -5.5, z: -6, w: 3.4, l: 12, h: 3.6, kind: 'booth' },
      { x: 11.5, z: -6, w: 3.4, l: 12, h: 3.6, kind: 'booth' },
      // Closed lane barriers on other toll lanes so you MUST use Weighbridge lane!
      { x: 3.0, z: -6, w: 10.5, l: 1.4, h: 1.2, kind: 'barrier' },
      { x: 24.0, z: -6, w: 18.0, l: 1.4, h: 1.2, kind: 'barrier' },
      // Customs parked trucks flanking Bay 03
      { x: 10.8, z: 22, w: 2.7, l: 7.4, h: 3.2, yaw: Math.PI, kind: 'parked_truck', color: 0x1b6fe5 },
      { x: 25.2, z: 22, w: 2.7, l: 7.4, h: 3.2, yaw: Math.PI, kind: 'parked_truck', color: 0xc93b2b }
    ]
  },

  // =========================================================================
  // JOB-04: OCEAN FERRY SHIP BOARDING!
  // Drive across a Steel Gangway Ramp directly ONTO a moored Ferry Ship Deck!
  // =========================================================================
  {
    id: 4,
    code: 'JOB-04',
    name: 'Ocean Ferry Ship Boarding',
    venue: 'ferry_ship',
    venueLabel: 'PACIFIC FERRY TERMINAL',
    difficulty: 'MEDIUM',
    weather: 'day',
    parTime: 56,
    reward: 310,
    instruction: 'DRIVE UP THE STEEL GANGWAY RAMP DIRECTLY ONTO THE FERRY SHIP DECK!',
    briefing: 'Final boarding call! Swing onto the concrete Quay Pier, climb the Steel Gangway Ramp directly onto the moored Ro-Ro Ferry Ship Deck (2.6m over the ocean) and park cleanly between vehicles on board!',
    startPos: [-28, -26],
    startYaw: 0,
    surfaces: [
      // Steel Gangway Ramp running East (+X, yaw = Math.PI/2) from x=-6 (y=0) to x=+14 (y=2.6) at z=0
      { x: 4, z: 0, w: 8.6, l: 20, yaw: Math.PI / 2, yStart: 0, yEnd: 2.6, kind: 'steel_gangway', guardrails: true },
      // Massive Ro-Ro Ferry Ship Vehicle Deck: x=+14..+38, z=-26..+26 at y=2.6!
      { x: 26, z: 0, w: 24, l: 52, yaw: 0, yStart: 2.6, yEnd: 2.6, kind: 'ship_deck', guardrails: true }
    ],
    checkpoints: [
      { x: 16, z: 0, y: 2.6, radius: 6.2, label: 'SHIP DECK BOARDED', kind: 'waypoint', holdSeconds: 0 }
    ],
    targetBay: { x: 26, z: 16, y: 2.6, yaw: 0, width: 4.5, length: 9.0, label: 'DECK LANE B' },
    cones: [
      { x: -8, z: -4.2, y: 0 }, { x: -8, z: 4.2, y: 0 },
      { x: 22.5, z: 8, y: 2.6 }, { x: 29.5, z: 8, y: 2.6 }
    ],
    obstacles: [
      // Quay Pier containers on shore
      { x: -24, z: 16, y: 0, w: 3.2, l: 10.5, h: 3.0, kind: 'container', color: 0x1b6fe5 },
      { x: -16, z: -22, y: 0, w: 2.7, l: 7.4, h: 3.2, kind: 'parked_truck', color: 0xe68a2e },
      // Vehicles already parked aboard the Ferry Ship Deck!
      { x: 19.2, z: 16, y: 2.6, w: 2.2, l: 4.6, h: 1.6, kind: 'parked_car', color: 0xe63946 },
      { x: 32.8, z: 16, y: 2.6, w: 2.7, l: 7.4, h: 3.2, kind: 'parked_truck', color: 0x2a8a5e },
      { x: 19.5, z: -14, y: 2.6, w: 2.8, l: 10.8, h: 3.3, kind: 'bus', color: 0x1b6fe5 },
      { x: 32.5, z: -14, y: 2.6, w: 2.2, l: 4.6, h: 1.6, kind: 'parked_car', color: 0xf4a261 }
    ]
  },

  // =========================================================================
  // JOB-05: DEAD-END ALLEY 3-POINT TURN & BLIND REVERSE
  // Roadwork blocks the street! Execute a tight 3-Point Turn & Reverse into Alley Bay!
  // =========================================================================
  {
    id: 5,
    code: 'JOB-05',
    name: 'Dead-End Alley 3-Point Turn',
    venue: 'alley_3point',
    venueLabel: 'OLD CITY SERVICE ALLEY',
    difficulty: 'MEDIUM',
    weather: 'sunset',
    parTime: 62,
    reward: 330,
    instruction: 'ROAD BLOCKED AHEAD! DO A 3-POINT TURN & REVERSE INTO THE SIDE ALLEY BAY',
    briefing: 'Roadwork has sealed the North Dead-End! Drive into the T-Junction pocket, perform a realistic 3-Point Turn using [D] and [R], and reverse cleanly into the East Service Alley Bay.',
    startPos: [-12, -32],
    startYaw: 0,
    checkpoints: [
      { x: -12, z: 14, radius: 6.5, label: 'DEAD-END TURN POCKET', kind: 'waypoint', holdSeconds: 0 }
    ],
    targetBay: { x: 18, z: 6, yaw: -Math.PI / 2, width: 4.5, length: 9.0, requireReverse: true, label: 'ALLEY DOCK (REV)' },
    cones: [
      { x: -16, z: 22 }, { x: -12, z: 22 }, { x: -8, z: 22 },
      { x: 8, z: 2.5 }, { x: 8, z: 9.5 }
    ],
    obstacles: [
      // Dead-end roadwork barricade + excavator blocking straight ahead!
      { x: -12, z: 26, w: 14, l: 1.5, h: 1.3, kind: 'barrier' },
      { x: -12, z: 32, w: 3.4, l: 5.2, h: 3.4, yaw: 0.5, kind: 'excavator' },
      // Narrow alley walls forming an L / T corridor
      { x: -24, z: -4, w: 4.0, l: 68, h: 7.5, kind: 'wall' },
      { x: 2, z: -20, w: 4.0, l: 34, h: 7.5, kind: 'wall' },
      { x: 16, z: 20, w: 28, l: 4.0, h: 7.5, kind: 'wall' },
      { x: 16, z: -6, w: 24, l: 4.0, h: 7.5, kind: 'wall' },
      // Parked city car along west curb narrowing the turn
      { x: -19, z: -12, w: 2.2, l: 4.6, h: 1.6, kind: 'parked_car', color: 0xe63946 },
      { x: -19, z: -4, w: 2.2, l: 4.6, h: 1.6, kind: 'parked_car', color: 0x457b9d }
    ]
  },

  // =========================================================================
  // JOB-06: LIVE TRAFFIC CROSSING & CURBSIDE PARALLEL PARK
  // Working Red/Green Traffic Signal + Live Crossing Cars/Buses + Parallel Park!
  // =========================================================================
  {
    id: 6,
    code: 'JOB-06',
    name: 'Live Traffic & Curb Parallel Park',
    venue: 'city_avenue',
    venueLabel: 'DOWNTOWN 4-LANE AVENUE',
    difficulty: 'MEDIUM',
    weather: 'day',
    parTime: 64,
    reward: 360,
    instruction: 'WATCH THE TRAFFIC LIGHT & CROSSING CARS • PARALLEL PARK ON FAR CURB',
    briefing: 'Busy Downtown intersection! Wait for a clean gap (or Green Signal) through live moving cross-traffic, pull past the front city bus, and parallel-park neatly at the East Curb.',
    startPos: [-24, -26],
    startYaw: 0,
    hasTrafficLight: true,
    movingTraffic: [
      { kind: 'car', color: 0xe63946, mode: 'line', x1: -40, z1: -5, x2: 40, z2: -5, speed: 9.5, yieldToTrafficLight: true },
      { kind: 'bus', color: 0xe69524, mode: 'line', x1: 40, z1: 5, x2: -40, z2: 5, speed: 7.8, yieldToTrafficLight: true },
      { kind: 'car', color: 0x2a9d8f, mode: 'line', x1: -40, z1: -5, x2: 40, z2: -5, speed: 9.5, phase: 0.5, yieldToTrafficLight: true }
    ],
    targetBay: { x: 16, z: 24, yaw: 0, width: 4.4, length: 9.4, label: 'CURB PARALLEL' },
    cones: [
      { x: 20.5, z: 19 }, { x: 20.5, z: 24 }, { x: 20.5, z: 29 }
    ],
    obstacles: [
      // Vehicles bracketing the Curbside Parallel Parking pocket on East Avenue
      { x: 16, z: 37.5, w: 2.8, l: 10.8, h: 3.3, kind: 'bus', color: 0x1b6fe5 },
      { x: 16, z: 11.5, w: 2.2, l: 4.8, h: 1.6, kind: 'parked_car', color: 0x457b9d },
      // Parked city trucks on West side across the street
      { x: -24, z: 24, w: 2.7, l: 7.4, h: 3.2, kind: 'parked_truck', color: 0xc93b2b },
      { x: 14, z: -24, w: 2.2, l: 4.6, h: 1.6, kind: 'parked_car', color: 0xf4a261 },
      { x: 22, z: -24, w: 2.2, l: 4.6, h: 1.6, kind: 'parked_car', color: 0x2a9d8f }
    ]
  },

  // =========================================================================
  // JOB-07: FULL TRUCKER SHIFT (REFUEL -> AUTOMATED TRUCK WASH -> NIGHT BERTH)
  // 3-Stage Realistic Shift with Spinning Brushes & Water Mist Wash Tunnel!
  // =========================================================================
  {
    id: 7,
    code: 'JOB-07',
    name: 'Shift: Refuel → Truck Wash → Park',
    venue: 'service_wash',
    venueLabel: 'EXPRESS TRUCK WASH PLAZA',
    difficulty: 'HARD',
    weather: 'night',
    parTime: 78,
    reward: 410,
    instruction: '1) REFUEL AT PUMP  →  2) DRIVE THROUGH TRUCK WASH  →  3) REVERSE PARK',
    briefing: 'Complete a full night trucker service shift! Stop at the Diesel Island to refuel, creep slowly through the automated spinning-brush Truck Wash Tunnel, then reverse cleanly into Night Berth 07.',
    startPos: [-22, -34],
    startYaw: 0,
    checkpoints: [
      { x: -22, z: -8, radius: 5.0, label: 'DIESEL PUMP (HOLD 1.5s)', kind: 'fuel', holdSeconds: 1.5 },
      { x: 0, z: 12, radius: 5.2, label: 'AUTOMATED TRUCK WASH', kind: 'wash', holdSeconds: 0.5 }
    ],
    targetBay: { x: 24, z: -18, yaw: 0, width: 4.4, length: 9.0, requireReverse: true, label: 'NIGHT BERTH 07' },
    cones: [
      { x: -4.2, z: 2 }, { x: 4.2, z: 2 },
      { x: 20.5, z: -9 }, { x: 27.5, z: -9 }
    ],
    obstacles: [
      // Fuel Islands on West side
      { x: -15.5, z: -8, w: 2.6, l: 8.5, h: 2.8, kind: 'fuel_pump' },
      { x: -28.5, z: -8, w: 2.6, l: 8.5, h: 2.8, kind: 'fuel_pump' },
      // Wash Tunnel Side Structural Walls (x = -5.5 and x = +5.5 at z = 12, leaving 9.2m clear center!)
      { x: -6.2, z: 12, w: 1.4, l: 14, h: 4.6, kind: 'wall' },
      { x: 6.2, z: 12, w: 1.4, l: 14, h: 4.6, kind: 'wall' },
      // Sleeping semi-trucks in Night Rest Yard
      { x: 17.0, z: -18, w: 2.7, l: 7.4, h: 3.2, kind: 'parked_truck', color: 0x1b6fe5 },
      { x: 31.0, z: -18, w: 2.7, l: 7.4, h: 3.2, kind: 'parked_truck', color: 0xe68a2e }
    ]
  },

  // =========================================================================
  // JOB-08: INDOOR WAREHOUSE PILLAR MAZE
  // Inside a covered Industrial Hangar with Steel Columns & Live Forklift!
  // =========================================================================
  {
    id: 8,
    code: 'JOB-08',
    name: 'Indoor Warehouse Pillar Maze',
    venue: 'indoor_warehouse',
    venueLabel: 'INDOOR LOGISTICS HANGAR',
    difficulty: 'HARD',
    weather: 'day',
    parTime: 68,
    reward: 450,
    instruction: 'WEAVE BETWEEN INDOOR STEEL PILLARS & FORKLIFT • REVERSE INTO SHUTTER 04',
    briefing: 'You are inside the main covered freight hangar! Thread cleanly between structural steel I-beam columns, watch out for the patrolling indoor forklift, and reverse neatly into Shutter Door 04.',
    startPos: [-22, -28],
    startYaw: 0,
    movingTraffic: [
      { kind: 'forklift', color: 0xf2b01e, mode: 'line', x1: -26, z1: 6, x2: 26, z2: 6, speed: 5.5 }
    ],
    targetBay: { x: 20, z: 24, yaw: Math.PI, width: 4.4, length: 9.0, requireReverse: true, label: 'SHUTTER 04 (REV)' },
    cones: [
      { x: -12, z: -14 }, { x: 8, z: -6 },
      { x: 16.5, z: 16 }, { x: 23.5, z: 16 }
    ],
    obstacles: [
      // Grid of Indoor Structural Steel Pillars
      { x: -12, z: -6, w: 1.8, l: 1.8, h: 14, kind: 'pillar' },
      { x: 4, z: -6, w: 1.8, l: 1.8, h: 14, kind: 'pillar' },
      { x: 20, z: -6, w: 1.8, l: 1.8, h: 14, kind: 'pillar' },
      { x: -12, z: 14, w: 1.8, l: 1.8, h: 14, kind: 'pillar' },
      { x: 4, z: 14, w: 1.8, l: 1.8, h: 14, kind: 'pillar' },
      // Indoor Freight Stacks & Parked Indoor Trailer
      { x: -24, z: 18, w: 3.2, l: 10.5, h: 3.0, kind: 'container', color: 0x2a8a5e },
      { x: 12.8, z: 24, w: 3.0, l: 10.5, h: 3.2, yaw: Math.PI, kind: 'trailer', color: 0xd9532f },
      { x: 27.2, z: 24, w: 2.7, l: 7.4, h: 3.2, yaw: Math.PI, kind: 'parked_truck', color: 0x1b6fe5 }
    ]
  },

  // =========================================================================
  // JOB-09: MOUNTAIN QUARRY HAIRPIN HILL & SUMMIT DUMP BAY
  // Climb a snowy dirt Uphill Switchback Ramp onto a 4.5m Cliff Platform!
  // =========================================================================
  {
    id: 9,
    code: 'JOB-09',
    name: 'Mountain Quarry Hairpin Slope',
    venue: 'quarry_hill',
    venueLabel: 'ALPINE QUARRY SUMMIT',
    difficulty: 'HARD',
    weather: 'snow',
    parTime: 72,
    reward: 490,
    instruction: 'CLIMB THE SNOWY HAIRPIN QUARRY RAMP & REVERSE INTO SUMMIT DUMP BAY',
    briefing: 'Put 6×6 traction to the test! Climb the icy gravel quarry ramp, make a wide 180° Hairpin switchback at the ridge, and reverse cleanly beside the summit excavator to dump your load.',
    startPos: [20, -32],
    startYaw: 0,
    surfaces: [
      // Gravel Uphill Ramp on East side climbing from z=-18 (y=0) to z=+14 (y=4.5) at x=+20
      { x: 20, z: -2, w: 11.5, l: 32, yaw: 0, yStart: 0, yEnd: 4.5, kind: 'dirt_ramp', guardrails: true },
      // Broad Summit Switchback Plateau: x=-26..+28, z=+14..+36 at y=4.5
      { x: 1, z: 25, w: 54, l: 22, yaw: 0, yStart: 4.5, yEnd: 4.5, kind: 'dirt_deck', guardrails: true },
      // West Cliff Dump Spur: x=-26..-6, z=-14..+14 at y=4.5
      { x: -16, z: 0, w: 20, l: 28, yaw: 0, yStart: 4.5, yEnd: 4.5, kind: 'dirt_deck', guardrails: true }
    ],
    checkpoints: [
      { x: 20, z: 24, y: 4.5, radius: 7.0, label: 'SUMMIT HAIRPIN TURN', kind: 'waypoint', holdSeconds: 0 }
    ],
    targetBay: { x: -16, z: -4, y: 4.5, yaw: 0, width: 4.5, length: 9.0, requireReverse: true, label: 'CLIFF DUMP (REV)' },
    cones: [
      { x: 15, z: -20, y: 0 }, { x: 25, z: -20, y: 0 },
      { x: -19.5, z: 5, y: 4.5 }, { x: -12.5, z: 5, y: 4.5 }
    ],
    obstacles: [
      // Base quarry excavator & boulders
      { x: 4, z: -26, y: 0, w: 3.4, l: 5.2, h: 3.4, yaw: 0.6, kind: 'excavator' },
      { x: 2, z: -10, y: 0, w: 4.2, l: 4.2, h: 3.2, kind: 'boulder' },
      // Summit machinery & boulders flanking the Cliff Dump Bay!
      { x: -23, z: -4, y: 4.5, w: 3.4, l: 5.2, h: 3.4, yaw: 0.2, kind: 'excavator' },
      { x: -9, z: -4, y: 4.5, w: 3.6, l: 3.6, h: 2.8, kind: 'boulder' },
      { x: -16, z: -12.5, y: 4.5, w: 14, l: 1.2, h: 1.2, kind: 'barrier' },
      { x: 0, z: 33, y: 4.5, w: 4.0, l: 4.0, h: 2.8, kind: 'boulder' }
    ]
  },

  // =========================================================================
  // JOB-10: AIRPORT CARGO TARMAC & JUMBO JET APRON
  // Sweep around a giant parked 3D Cargo Airplane & reverse to its Rear Ramp!
  // =========================================================================
  {
    id: 10,
    code: 'JOB-10',
    name: 'Airport Jumbo Jet Cargo Apron',
    venue: 'airport_apron',
    venueLabel: 'INTL AIRPORT TARMAC',
    difficulty: 'HARD',
    weather: 'sunset',
    parTime: 66,
    reward: 540,
    instruction: 'SWEEP AROUND THE JUMBO CARGO JET WING & REVERSE TO ITS REAR CARGO HOLD!',
    briefing: 'Airside clearance granted! Respect the wide swept wingspan of the parked QT-747 Cargo Jet, loop cleanly around its starboard wingtip, and reverse-align flush with the lowered tail cargo ramp.',
    startPos: [-28, -30],
    startYaw: 0,
    checkpoints: [
      { x: 24, z: -12, radius: 7.5, label: 'STARBOARD WING CLEARANCE', kind: 'waypoint', holdSeconds: 0 }
    ],
    movingTraffic: [
      { kind: 'car', color: 0xf2b729, mode: 'line', x1: -36, z1: -22, x2: 36, z2: -22, speed: 7.2 }
    ],
    targetBay: { x: 0, z: 22, yaw: 0, width: 4.5, length: 9.0, requireReverse: true, label: 'AIRCRAFT HOLD (REV)' },
    cones: [
      { x: -18, z: -2 }, { x: 18, z: -2 },
      { x: -3.8, z: 15 }, { x: 3.8, z: 15 }
    ],
    obstacles: [
      // Exact-fit invisible collision hitboxes matching the giant 3D Cargo Jet fuselage & swept wings!
      { x: 0, z: -2, w: 5.2, l: 22, h: 6.2, kind: 'invisible_collider' },
      { x: -12.5, z: -2, w: 15, l: 4.5, h: 3.4, kind: 'invisible_collider' },
      { x: 12.5, z: -2, w: 15, l: 4.5, h: 3.4, kind: 'invisible_collider' },
      // Airport Ground Support Vehicles
      { x: -20, z: 22, w: 2.7, l: 7.4, h: 3.2, kind: 'parked_truck', color: 0xf2b729 },
      { x: 20, z: 22, w: 2.7, l: 7.4, h: 3.2, kind: 'parked_truck', color: 0x1b6fe5 }
    ]
  },

  // =========================================================================
  // JOB-11: DRIVING SCHOOL DOUBLE-U & S-CURVE LICENSE TRACK
  // Complete two 180° Hairpin Loops + S-Chicane without hitting a cone!
  // =========================================================================
  {
    id: 11,
    code: 'JOB-11',
    name: 'Pro License Double-U & S-Track',
    venue: 'license_track',
    venueLabel: 'TRUCK DRIVING ACADEMY',
    difficulty: 'EXPERT',
    weather: 'day',
    parTime: 78,
    reward: 600,
    instruction: 'RUN THE DOUBLE-U HAIRPIN + S-TRACK CLEANLY & REVERSE INTO EXAM BOX',
    briefing: 'Official Heavy License Practical Exam! Thread the West Lane, whip a clean 180° Hairpin around the North Loop, sweep through the Center S-Lane, round the South Hairpin, and reverse into the Final Exam Box!',
    startPos: [-26, -32],
    startYaw: 0,
    checkpoints: [
      { x: -26, z: 22, radius: 7.0, label: 'HAIRPIN LOOP 1 (180°)', kind: 'waypoint', holdSeconds: 0 },
      { x: 0, z: -22, radius: 7.0, label: 'HAIRPIN LOOP 2 (180°)', kind: 'waypoint', holdSeconds: 0 }
    ],
    targetBay: { x: 26, z: 24, yaw: Math.PI, width: 4.3, length: 8.8, requireReverse: true, label: 'EXAM BOX (REV)' },
    cones: [
      // West lane chicane cones
      { x: -31, z: -12 }, { x: -21, z: -12 },
      { x: -31, z: 8 }, { x: -21, z: 8 },
      // Center lane S-curve cones
      { x: -5, z: 8 }, { x: 5, z: 8 },
      { x: -5, z: -8 }, { x: 5, z: -8 },
      // Final box gate cones
      { x: 22.5, z: 16 }, { x: 29.5, z: 16 }
    ],
    obstacles: [
      // Two tall concrete circuit spine dividers forcing true Double-U Hairpin loops!
      { x: -13, z: -6, w: 2.2, l: 42, h: 1.4, kind: 'barrier' },
      { x: 13, z: 6, w: 2.2, l: 42, h: 1.4, kind: 'barrier' },
      // Exam box flank barriers
      { x: 20, z: 24, w: 1.4, l: 10, h: 1.2, kind: 'barrier' },
      { x: 32, z: 24, w: 1.4, l: 10, h: 1.2, kind: 'barrier' },
      { x: 26, z: 31, w: 12, l: 1.4, h: 1.2, kind: 'barrier' }
    ]
  },

  // =========================================================================
  // JOB-12: MASTER BOSS — HITCH ARTICULATED CARGO TRAILER & PARK TOGETHER!
  // Reverse onto the parked 40ft Trailer to Couple it, haul it around & park!
  // =========================================================================
  {
    id: 12,
    code: 'JOB-12',
    name: 'BOSS: Hitch Trailer & Master Dock',
    venue: 'port_trailer_hub',
    venueLabel: 'GRAND NIGHT FREIGHT PORT',
    difficulty: 'EXPERT',
    weather: 'night',
    parTime: 96,
    reward: 900,
    instruction: '1) REVERSE TO HITCH THE 40FT TRAILER  →  2) HAUL & PARK FULL RIG AT MASTER DOCK!',
    briefing: 'Ultimate Master Trucker Boss Exam! Reverse your QT-08 rear bumper to the glowing coupler of the parked 40ft Cargo Trailer until it latches — then haul the articulated tractor-trailer around the yard and align cleanly in the 18m Master Dock!',
    startPos: [-22, 6],
    startYaw: 0,
    hitchTrailer: {
      x: -22,
      z: -10,
      yaw: 0,
      width: 2.8,
      length: 9.2,
      color: 0xd94b38
    },
    movingTraffic: [
      { kind: 'forklift', color: 0xf2b01e, mode: 'line', x1: -10, z1: 36, x2: 34, z2: 36, speed: 5.0 }
    ],
    targetBay: { x: 20, z: -6, yaw: Math.PI, width: 4.8, length: 18.0, label: 'MASTER TRAILER DOCK' },
    cones: [
      { x: 16.2, z: 6 }, { x: 23.8, z: 6 }
    ],
    obstacles: [
      // Center freight containers you must haul your articulated rig around
      { x: 0, z: 2, w: 3.2, l: 10.5, h: 3.0, kind: 'container', color: 0x1b6fe5 },
      { x: 0, z: -12, w: 3.2, l: 10.5, h: 3.0, kind: 'container', color: 0x2a8a5e },
      // Parked rigs flanking the 18m Master Trailer Dock
      { x: 12.2, z: -6, w: 3.0, l: 11.5, h: 3.2, yaw: Math.PI, kind: 'trailer', color: 0xe68a2e },
      { x: 27.8, z: -6, w: 3.2, l: 11.5, h: 3.0, yaw: Math.PI, kind: 'container', color: 0x1b6fe5 }
    ]
  },

  // =========================================================================
  // JOB-13: HIGHWAY FLYOVER OVERPASS CROSSING
  // Climb the West Concrete Ramp, cross the 4.0m Highway Overpass & descend East!
  // =========================================================================
  {
    id: 13,
    code: 'JOB-13',
    name: 'Highway Flyover Overpass',
    venue: 'overpass_bridge',
    venueLabel: 'INTERSTATE FLYOVER',
    difficulty: 'MEDIUM',
    weather: 'day',
    parTime: 64,
    reward: 380,
    instruction: 'CLIMB WEST RAMP • CROSS 4M OVERPASS • DESCEND EAST RAMP & PARK IN REST BAY',
    briefing: 'Interstate bridge crossing! Climb the West concrete approach ramp onto the 4.0m elevated Highway Overpass, sweep across the deck above live highway traffic, descend the East ramp and park in Highway Rest Bay.',
    startPos: [-24, -30],
    startYaw: 0,
    surfaces: [
      { x: -24, z: 0, w: 10.5, l: 28, yaw: 0, yStart: 0, yEnd: 4.0, kind: 'concrete_ramp', guardrails: true },
      { x: 0, z: 23, w: 59, l: 18, yaw: 0, yStart: 4.0, yEnd: 4.0, kind: 'concrete_deck', guardrails: true },
      { x: 24, z: 0, w: 10.5, l: 28, yaw: 0, yStart: 0, yEnd: 4.0, kind: 'concrete_ramp', guardrails: true }
    ],
    checkpoints: [
      { x: -24, z: 23, y: 4.0, radius: 7.0, label: 'WEST OVERPASS CREST', kind: 'waypoint', holdSeconds: 0 },
      { x: 24, z: 23, y: 4.0, radius: 7.0, label: 'EAST DESCENT APPROACH', kind: 'waypoint', holdSeconds: 0 }
    ],
    movingTraffic: [
      { kind: 'car', color: 0xe63946, mode: 'line', x1: -12, z1: -4, x2: 12, z2: -4, speed: 7.5, y: 0 },
      { kind: 'bus', color: 0x1b6fe5, mode: 'line', x1: 12, z1: 4, x2: -12, z2: 4, speed: 6.2, y: 0 }
    ],
    targetBay: { x: 24, z: -30, y: 0, yaw: Math.PI, width: 4.6, length: 9.0, label: 'HIGHWAY REST BAY' },
    cones: [
      { x: -28, z: -16, y: 0 }, { x: -20, z: -16, y: 0 },
      { x: 20, z: -18, y: 0 }, { x: 28, z: -18, y: 0 }
    ],
    obstacles: [
      // Ground trucks flanking Highway Rest Bay
      { x: 16.2, z: -30, y: 0, w: 2.7, l: 7.4, h: 3.2, yaw: Math.PI, kind: 'parked_truck', color: 0xe68a2e },
      { x: 31.8, z: -30, y: 0, w: 2.7, l: 7.4, h: 3.2, yaw: Math.PI, kind: 'parked_truck', color: 0x2a8a5e },
      // Overpass maintenance truck parked on far north lane
      { x: 0, z: 29.5, y: 4.0, w: 2.7, l: 7.4, h: 3.2, yaw: Math.PI / 2, kind: 'parked_truck', color: 0xf2b729 }
    ]
  },

  // =========================================================================
  // JOB-14: OIL REFINERY FUEL RACK & HAZMAT REVERSE
  // Fill up at the Tanker Rack to open the Refinery Gate, then reverse into Hazmat Bay!
  // =========================================================================
  {
    id: 14,
    code: 'JOB-14',
    name: 'Refinery Tanker Fill & Hazmat Bay',
    venue: 'oil_refinery',
    venueLabel: 'COASTAL OIL REFINERY',
    difficulty: 'MEDIUM',
    weather: 'sunset',
    parTime: 66,
    reward: 420,
    instruction: '1) HOLD AT TANKER FILL RACK  →  2) CLEAR PIPEWAY  →  3) REVERSE INTO HAZMAT BAY',
    briefing: 'Hazmat fuel dispatch! Pull into the West Tanker Fill Rack and hold 1.5s until pressurized — the Refinery Security Gate will open. Loop around the North pipeway pillars and reverse cleanly into Hazmat Bay 14.',
    startPos: [-28, -32],
    startYaw: 0,
    checkpoints: [
      { x: -28, z: 2, radius: 5.0, label: 'TANKER FILL RACK (HOLD)', kind: 'fuel', holdSeconds: 1.5 },
      { x: 4, z: 26, radius: 7.0, label: 'NORTH PIPEWAY TURN', kind: 'waypoint', holdSeconds: 0 }
    ],
    boomGate: {
      x: -28,
      z: 14,
      w: 9.0,
      yaw: 0,
      opensAfterCheckpointIndex: 0
    },
    targetBay: { x: 26, z: -18, yaw: 0, width: 4.5, length: 9.0, requireReverse: true, label: 'HAZMAT BAY 14 (REV)' },
    cones: [
      { x: -32, z: -12 }, { x: -24, z: -12 },
      { x: 22.5, z: -9 }, { x: 29.5, z: -9 }
    ],
    obstacles: [
      // Refinery Fuel Islands flanking the loading lane
      { x: -35.5, z: 2, w: 2.6, l: 9.5, h: 2.8, kind: 'fuel_pump' },
      { x: -20.5, z: 2, w: 2.6, l: 9.5, h: 2.8, kind: 'fuel_pump' },
      // Security barrier wall preventing shortcut past boom gate
      { x: -10, z: 14, w: 18, l: 1.4, h: 1.2, kind: 'barrier' },
      // Pipeway structural steel columns in center yard
      { x: 0, z: 0, w: 2.0, l: 2.0, h: 10, kind: 'pillar' },
      { x: 0, z: -18, w: 2.0, l: 2.0, h: 10, kind: 'pillar' },
      // Parked tankers flanking Hazmat Bay 14
      { x: 18.5, z: -18, w: 2.7, l: 7.4, h: 3.2, kind: 'parked_truck', color: 0xc93b2b },
      { x: 33.5, z: -18, w: 2.7, l: 7.4, h: 3.2, kind: 'parked_truck', color: 0xe68a2e }
    ]
  },

  // =========================================================================
  // JOB-15: DEEP-SEA CONTAINER LABYRINTH
  // Weave through towering Shipping Container Aisles & reverse into Crane Berth 15!
  // =========================================================================
  {
    id: 15,
    code: 'JOB-15',
    name: 'Deep-Sea Container Labyrinth',
    venue: 'container_maze',
    venueLabel: 'DEEP-SEA PORT MAZE',
    difficulty: 'HARD',
    weather: 'day',
    parTime: 72,
    reward: 470,
    instruction: 'THREAD THE CONTAINER AISLES • WATCH THE FORKLIFT • REVERSE INTO CRANE BERTH 15',
    briefing: 'Navigate the deep-sea shipping container maze! Thread North up the West Aisle, dodge the patrolling yard forklift, cut South through the Center Corridor, then swing East and reverse cleanly into Crane Berth 15.',
    startPos: [-30, -32],
    startYaw: 0,
    checkpoints: [
      { x: -30, z: 24, radius: 7.0, label: 'WEST AISLE EXIT', kind: 'waypoint', holdSeconds: 0 },
      { x: 0, z: -24, radius: 7.0, label: 'CENTER SWITCHBACK', kind: 'waypoint', holdSeconds: 0 }
    ],
    movingTraffic: [
      { kind: 'forklift', color: 0xf2b01e, mode: 'line', x1: -22, z1: 28, x2: 14, z2: 28, speed: 5.2 }
    ],
    targetBay: { x: 28, z: 22, yaw: Math.PI, width: 4.4, length: 9.0, requireReverse: true, label: 'CRANE BERTH 15 (REV)' },
    cones: [
      { x: -34, z: 0 }, { x: -26, z: 0 },
      { x: 24.5, z: 13 }, { x: 31.5, z: 13 }
    ],
    obstacles: [
      // West Spine Containers (forces driving North to z=24)
      { x: -16, z: -26, w: 3.2, l: 11.5, h: 3.0, kind: 'container', color: 0x1b6fe5 },
      { x: -16, z: -10, w: 3.2, l: 11.5, h: 3.0, kind: 'container', color: 0xd94b38 },
      { x: -16, z: 6, w: 3.2, l: 11.5, h: 3.0, kind: 'container', color: 0x2a8a5e },
      // East Spine Containers (forces driving South to z=-24)
      { x: 14, z: 16, w: 3.2, l: 11.5, h: 3.0, kind: 'container', color: 0xe68a2e },
      { x: 14, z: 0, w: 3.2, l: 11.5, h: 3.0, kind: 'container', color: 0x1b6fe5 },
      { x: 14, z: -14, w: 3.2, l: 11.5, h: 3.0, kind: 'container', color: 0xd94b38 },
      // Crane Berth 15 Flanking Containers
      { x: 20.8, z: 22, w: 3.2, l: 10.5, h: 3.0, yaw: Math.PI, kind: 'container', color: 0x2a8a5e },
      { x: 35.2, z: 22, w: 3.2, l: 10.5, h: 3.0, yaw: Math.PI, kind: 'container', color: 0x1b6fe5 }
    ]
  },

  // =========================================================================
  // JOB-16: MIDNIGHT STADIUM CONCERT STAGE DELIVERY
  // Clear Stadium Security Gate, yield to VIP Shuttle Bus & reverse to Backstage Dock!
  // =========================================================================
  {
    id: 16,
    code: 'JOB-16',
    name: 'Midnight Concert Stage Delivery',
    venue: 'stadium_delivery',
    venueLabel: 'GRAND ARENA PLAZA',
    difficulty: 'MEDIUM',
    weather: 'night',
    parTime: 64,
    reward: 460,
    instruction: 'PASS STADIUM SECURITY GATE • YIELD TO VIP BUS • REVERSE TO BACKSTAGE DOCK',
    briefing: 'Soundcheck starts in 2 minutes! Stop at the Grand Arena Security Checkpoint to raise the boom barrier, watch for the patrolling VIP shuttle bus, and reverse your rig cleanly between the parked tour buses.',
    startPos: [0, -34],
    startYaw: 0,
    checkpoints: [
      { x: 0, z: -16, radius: 5.0, label: 'STADIUM SECURITY (HOLD)', kind: 'weighbridge', holdSeconds: 1.5 }
    ],
    boomGate: {
      x: 0,
      z: -5,
      w: 9.0,
      yaw: 0,
      opensAfterCheckpointIndex: 0
    },
    movingTraffic: [
      { kind: 'bus', color: 0x2a9d8f, mode: 'line', x1: -32, z1: 8, x2: 32, z2: 8, speed: 6.4 }
    ],
    targetBay: { x: -24, z: 26, yaw: Math.PI, width: 4.5, length: 9.0, requireReverse: true, label: 'STAGE DOCK (REV)' },
    cones: [
      { x: -4.2, z: -24 }, { x: 4.2, z: -24 },
      { x: -27.5, z: 17 }, { x: -20.5, z: 17 }
    ],
    obstacles: [
      // Security Gate Booths & Perimeter Barriers
      { x: -8, z: -9, w: 3.4, l: 9.0, h: 3.6, kind: 'booth' },
      { x: 8, z: -9, w: 3.4, l: 9.0, h: 3.6, kind: 'booth' },
      { x: -25, z: -9, w: 24, l: 1.4, h: 1.2, kind: 'barrier' },
      { x: 25, z: -9, w: 24, l: 1.4, h: 1.2, kind: 'barrier' },
      // Concert Tour Buses flanking Backstage Dock
      { x: -32, z: 26, w: 2.8, l: 10.8, h: 3.3, yaw: Math.PI, kind: 'bus', color: 0x1b6fe5 },
      { x: -16, z: 26, w: 2.8, l: 10.8, h: 3.3, yaw: Math.PI, kind: 'bus', color: 0xe63946 },
      // VIP Crew Vehicles on East Plaza
      { x: 22, z: 26, w: 2.2, l: 4.6, h: 1.6, kind: 'parked_car', color: 0xf4a261 },
      { x: 30, z: 26, w: 2.2, l: 4.6, h: 1.6, kind: 'parked_car', color: 0x457b9d }
    ]
  },

  // =========================================================================
  // JOB-17: MIDNIGHT ROTARY RUSH HOUR (FULL 360° LOOP)
  // 3 Live Circulating Vehicles at Night + Full 360° Fountain Loop + Reverse Bay!
  // =========================================================================
  {
    id: 17,
    code: 'JOB-17',
    name: 'Midnight Rotary 360° Rush Hour',
    venue: 'roundabout_plaza',
    venueLabel: 'CITY ROTARY CHOWK',
    difficulty: 'HARD',
    weather: 'night',
    parTime: 68,
    reward: 520,
    instruction: 'LOOP 360° AROUND THE NIGHT ROTARY THROUGH 3 TRAFFIC LANES & REVERSE PARK',
    briefing: 'Night rush hour at the City Rotary Chowk! Merge into 3 live circulating traffic rings, complete a full 360° sweep around the illuminated fountain, and reverse cleanly into the Southeast Night Plaza Bay.',
    startPos: [-28, -28],
    startYaw: Math.PI / 2,
    checkpoints: [
      { x: 16, z: 0, radius: 7.5, label: 'EAST ROTARY LANE', kind: 'waypoint', holdSeconds: 0 },
      { x: 0, z: 16, radius: 7.5, label: 'NORTH ROTARY LANE', kind: 'waypoint', holdSeconds: 0 },
      { x: -16, z: 0, radius: 7.5, label: 'WEST ROTARY EXIT', kind: 'waypoint', holdSeconds: 0 }
    ],
    movingTraffic: [
      { kind: 'car', color: 0xe63946, mode: 'circle', cx: 0, cz: 0, radius: 14.0, angularSpeed: 0.45, phase: 0.4 },
      { kind: 'bus', color: 0x1b6fe5, mode: 'circle', cx: 0, cz: 0, radius: 18.2, angularSpeed: 0.30, phase: 2.6 },
      { kind: 'car', color: 0xf4a261, mode: 'circle', cx: 0, cz: 0, radius: 21.5, angularSpeed: 0.36, phase: 4.8 }
    ],
    targetBay: { x: 29, z: -18, yaw: -Math.PI / 2, width: 4.4, length: 9.0, requireReverse: true, label: 'NIGHT PLAZA (REV)' },
    cones: [
      { x: 20, z: -14 }, { x: 20, z: -22 }
    ],
    obstacles: [
      { x: 0, z: 0, w: 12.8, l: 12.8, h: 4.0, kind: 'fountain' },
      // Parked vehicles flanking SE Reverse Bay
      { x: 29, z: -25.2, w: 2.2, l: 4.6, h: 1.6, yaw: -Math.PI / 2, kind: 'parked_car', color: 0x2a9d8f },
      { x: 29, z: -10.8, w: 2.2, l: 4.6, h: 1.6, yaw: -Math.PI / 2, kind: 'parked_car', color: 0x457b9d },
      // Parked trucks on NW corner
      { x: -29, z: 18, w: 2.7, l: 7.4, h: 3.2, yaw: Math.PI / 2, kind: 'parked_truck', color: 0xe68a2e }
    ]
  },

  // =========================================================================
  // JOB-18: BLIZZARD ROOFTOP DESCENT & GROUND REVERSE
  // Start ON the snowy 2nd Floor Rooftop, descend the 3D Ramp & reverse on Ground!
  // =========================================================================
  {
    id: 18,
    code: 'JOB-18',
    name: 'Blizzard Rooftop Ramp Descent',
    venue: 'rooftop_garage',
    venueLabel: 'SKYLINE PARKING DECK',
    difficulty: 'HARD',
    weather: 'snow',
    parTime: 66,
    reward: 540,
    instruction: 'DESCEND THE ICY 2ND FLOOR RAMP TO GROUND LEVEL & REVERSE INTO SHELTER BAY',
    briefing: 'Snowstorm alert on Skyline Deck! You start high on Level 2 (4.2m). Keep steady control in the snow, sweep around the upper deck, descend the concrete ramp carefully to ground level and reverse into Ground Shelter Bay.',
    startPos: [14, -10],
    startY: 4.2,
    startYaw: 0,
    surfaces: [
      { x: -22, z: -1, w: 10.5, l: 30, yaw: 0, yStart: 0, yEnd: 4.2, kind: 'concrete_ramp', guardrails: true },
      { x: -2, z: 25, w: 52, l: 22, yaw: 0, yStart: 4.2, yEnd: 4.2, kind: 'concrete_deck', guardrails: true },
      { x: 14, z: -2, w: 20, l: 32, yaw: 0, yStart: 4.2, yEnd: 4.2, kind: 'concrete_deck', guardrails: true }
    ],
    checkpoints: [
      { x: -22, z: 22, y: 4.2, radius: 7.0, label: 'RAMP DESCENT ENTRY', kind: 'waypoint', holdSeconds: 0 },
      { x: -22, z: -24, y: 0, radius: 7.0, label: 'GROUND FLOOR REACHED', kind: 'waypoint', holdSeconds: 0 }
    ],
    targetBay: { x: 8, z: -30, y: 0, yaw: 0, width: 4.4, length: 9.0, requireReverse: true, label: 'SHELTER BAY (REV)' },
    cones: [
      { x: -26, z: -18, y: 0 }, { x: -18, z: -18, y: 0 },
      { x: 4.5, z: -22, y: 0 }, { x: 11.5, z: -22, y: 0 }
    ],
    obstacles: [
      // Rooftop parked cars on Level 2
      { x: 0, z: 31, y: 4.2, w: 2.2, l: 4.6, h: 1.6, yaw: Math.PI / 2, kind: 'parked_car', color: 0xe63946 },
      { x: 7.2, z: -10, y: 4.2, w: 2.2, l: 4.6, h: 1.6, kind: 'parked_car', color: 0x2a9d8f },
      // Ground Floor vehicles flanking Shelter Bay
      { x: 0.5, z: -30, y: 0, w: 2.7, l: 7.4, h: 3.2, kind: 'parked_truck', color: 0x1b6fe5 },
      { x: 15.5, z: -30, y: 0, w: 2.7, l: 7.4, h: 3.2, kind: 'parked_truck', color: 0xe68a2e }
    ]
  },

  // =========================================================================
  // JOB-19: SUNSET FERRY UNLOADING & QUAY CUSTOMS DOCK
  // Start ABOARD the Ro-Ro Ferry Ship Deck, drive DOWN the Steel Gangway & reverse!
  // =========================================================================
  {
    id: 19,
    code: 'JOB-19',
    name: 'Sunset Ferry Ship Unloading',
    venue: 'ferry_ship',
    venueLabel: 'PACIFIC FERRY TERMINAL',
    difficulty: 'HARD',
    weather: 'sunset',
    parTime: 66,
    reward: 570,
    instruction: 'DISEMBARK THE FERRY DECK DOWN THE STEEL GANGWAY & REVERSE INTO SHORE DOCK',
    briefing: 'The Ro-Ro Ferry has docked at sunset! Maneuver off the 2.6m ship deck, descend the Steel Gangway Ramp cleanly onto the concrete Quay Pier, and reverse-park between the coastal freight containers.',
    startPos: [26, 16],
    startY: 2.6,
    startYaw: Math.PI,
    surfaces: [
      { x: 4, z: 0, w: 8.6, l: 20, yaw: Math.PI / 2, yStart: 0, yEnd: 2.6, kind: 'steel_gangway', guardrails: true },
      { x: 26, z: 0, w: 24, l: 52, yaw: 0, yStart: 2.6, yEnd: 2.6, kind: 'ship_deck', guardrails: true }
    ],
    checkpoints: [
      { x: 14, z: 0, y: 2.6, radius: 6.5, label: 'GANGWAY EXIT', kind: 'waypoint', holdSeconds: 0 },
      { x: -14, z: 0, y: 0, radius: 7.0, label: 'QUAY PIER CLEARED', kind: 'waypoint', holdSeconds: 0 }
    ],
    targetBay: { x: -26, z: 24, y: 0, yaw: Math.PI, width: 4.4, length: 9.0, requireReverse: true, label: 'SHORE DOCK (REV)' },
    cones: [
      { x: -8, z: -4.2, y: 0 }, { x: -8, z: 4.2, y: 0 },
      { x: -29.5, z: 15, y: 0 }, { x: -22.5, z: 15, y: 0 }
    ],
    obstacles: [
      // Vehicles aboard the Ferry Deck
      { x: 19.2, z: 16, y: 2.6, w: 2.2, l: 4.6, h: 1.6, kind: 'parked_car', color: 0xe63946 },
      { x: 32.8, z: 16, y: 2.6, w: 2.2, l: 4.6, h: 1.6, kind: 'parked_car', color: 0xf4a261 },
      { x: 26, z: -16, y: 2.6, w: 2.8, l: 10.8, h: 3.3, yaw: Math.PI / 2, kind: 'bus', color: 0x1b6fe5 },
      // Containers on Quay Pier flanking Shore Dock
      { x: -33.2, z: 24, y: 0, w: 3.2, l: 10.5, h: 3.0, yaw: Math.PI, kind: 'container', color: 0x2a8a5e },
      { x: -18.8, z: 24, y: 0, w: 3.2, l: 10.5, h: 3.0, yaw: Math.PI, kind: 'container', color: 0xd94b38 },
      { x: -24, z: -22, y: 0, w: 2.7, l: 7.4, h: 3.2, kind: 'parked_truck', color: 0xe68a2e }
    ]
  },

  // =========================================================================
  // JOB-20: NIGHT RUSH 4-LANE AVENUE & DOUBLE CROSSING
  // Cross live 4-Lane Traffic TWICE under working Signals & reverse-parallel park!
  // =========================================================================
  {
    id: 20,
    code: 'JOB-20',
    name: 'Night Rush 4-Lane Double Crossing',
    venue: 'city_avenue',
    venueLabel: 'DOWNTOWN 4-LANE AVENUE',
    difficulty: 'HARD',
    weather: 'night',
    parTime: 74,
    reward: 600,
    instruction: 'CROSS LIVE 4-LANE NIGHT TRAFFIC TWICE & REVERSE PARALLEL PARK AT SE CURB',
    briefing: 'Heavy midnight downtown traffic! Time the traffic signal to cross Northbound to the Depot Drop Point, U-turn back across all 4 live lanes of moving cars and buses, and reverse-parallel park at the Southeast VIP Curb.',
    startPos: [-28, -28],
    startYaw: 0,
    hasTrafficLight: true,
    checkpoints: [
      { x: -16, z: 24, radius: 7.0, label: 'NORTH DEPOT DROP', kind: 'waypoint', holdSeconds: 0 }
    ],
    movingTraffic: [
      { kind: 'car', color: 0xe63946, mode: 'line', x1: -40, z1: -5, x2: 40, z2: -5, speed: 10.2, yieldToTrafficLight: true },
      { kind: 'car', color: 0x2a9d8f, mode: 'line', x1: -40, z1: -5, x2: 40, z2: -5, speed: 10.2, phase: 0.52, yieldToTrafficLight: true },
      { kind: 'bus', color: 0xe69524, mode: 'line', x1: 40, z1: 5, x2: -40, z2: 5, speed: 8.2, yieldToTrafficLight: true },
      { kind: 'truck', color: 0x1b6fe5, mode: 'line', x1: 40, z1: 5, x2: -40, z2: 5, speed: 8.2, phase: 0.5, yieldToTrafficLight: true }
    ],
    targetBay: { x: 24, z: -24, yaw: Math.PI, width: 4.3, length: 9.2, requireReverse: true, label: 'CURB VIP 20 (REV)' },
    cones: [
      { x: 28.5, z: -19 }, { x: 28.5, z: -24 }, { x: 28.5, z: -29 }
    ],
    obstacles: [
      // Vehicles bracketing SE Curb Parallel Pocket
      { x: 24, z: -36.5, w: 2.2, l: 4.8, h: 1.6, kind: 'parked_car', color: 0x457b9d },
      { x: 24, z: -12.5, w: 2.2, l: 4.8, h: 1.6, kind: 'parked_car', color: 0xf4a261 },
      // Parked city trucks on North curb
      { x: 16, z: 28, w: 2.8, l: 10.8, h: 3.3, kind: 'bus', color: 0x1b6fe5 },
      { x: -30, z: 24, w: 2.7, l: 7.4, h: 3.2, kind: 'parked_truck', color: 0xc93b2b }
    ]
  },

  // =========================================================================
  // JOB-21: NIGHT QUARRY CLIFFSIDE LOADING & SWITCHBACK
  // Pitch-black Alpine Quarry! Climb to 4.5m Summit, Load Cargo & Reverse on Cliff!
  // =========================================================================
  {
    id: 21,
    code: 'JOB-21',
    name: 'Night Quarry Summit Load & Dump',
    venue: 'quarry_hill',
    venueLabel: 'ALPINE QUARRY SUMMIT',
    difficulty: 'EXPERT',
    weather: 'night',
    parTime: 78,
    reward: 650,
    instruction: 'CLIMB NIGHT QUARRY RAMP • HOLD AT SUMMIT LOADER • REVERSE TO CLIFF DUMP',
    briefing: 'Night shift at Alpine Quarry! Flip on high beams, climb the steep 4.5m gravel ramp, hold 1.5s under the Summit Loader to take on crushed ore, then thread the cliff spur and reverse beside the summit excavator.',
    startPos: [20, -32],
    startYaw: 0,
    surfaces: [
      { x: 20, z: -2, w: 11.5, l: 32, yaw: 0, yStart: 0, yEnd: 4.5, kind: 'dirt_ramp', guardrails: true },
      { x: 1, z: 25, w: 54, l: 22, yaw: 0, yStart: 4.5, yEnd: 4.5, kind: 'dirt_deck', guardrails: true },
      { x: -16, z: 0, w: 20, l: 28, yaw: 0, yStart: 4.5, yEnd: 4.5, kind: 'dirt_deck', guardrails: true }
    ],
    checkpoints: [
      { x: 4, z: 24, y: 4.5, radius: 5.5, label: 'SUMMIT ORE LOADER (HOLD)', kind: 'loading', holdSeconds: 1.5 }
    ],
    targetBay: { x: -16, z: -5, y: 4.5, yaw: 0, width: 4.4, length: 9.0, requireReverse: true, label: 'NIGHT CLIFF (REV)' },
    cones: [
      { x: 15, z: -20, y: 0 }, { x: 25, z: -20, y: 0 },
      { x: -19.5, z: 5, y: 4.5 }, { x: -12.5, z: 5, y: 4.5 }
    ],
    obstacles: [
      { x: 4, z: -24, y: 0, w: 3.4, l: 5.2, h: 3.4, yaw: 0.5, kind: 'excavator' },
      { x: -23, z: -5, y: 4.5, w: 3.4, l: 5.2, h: 3.4, yaw: 0.2, kind: 'excavator' },
      { x: -9, z: -5, y: 4.5, w: 3.4, l: 3.4, h: 2.8, kind: 'boulder' },
      { x: -16, z: -12.8, y: 4.5, w: 14, l: 1.2, h: 1.2, kind: 'barrier' },
      { x: 4, z: 33.5, y: 4.5, w: 3.8, l: 3.8, h: 2.8, kind: 'boulder' }
    ]
  },

  // =========================================================================
  // JOB-22: BLIZZARD AIRSIDE REFUEL & JUMBO JET REVERSE
  // Heavy Snow on Airport Tarmac! Refuel -> Dodge 2 Follow-Me Cars -> Jumbo Hold!
  // =========================================================================
  {
    id: 22,
    code: 'JOB-22',
    name: 'Blizzard Airside Refuel & Jumbo Hold',
    venue: 'airport_apron',
    venueLabel: 'INTL AIRPORT TARMAC',
    difficulty: 'EXPERT',
    weather: 'snow',
    parTime: 80,
    reward: 700,
    instruction: '1) REFUEL AT WEST APRON  →  2) CLEAR WINGTIP  →  3) REVERSE TO JUMBO HOLD',
    briefing: 'Zero-visibility blizzard airside operations! First top off Jet-A1 at the West Fuel Island, dodge two patrolling Follow-Me service vehicles, sweep cleanly around the giant QT-747 wing and reverse flush to the tail ramp.',
    startPos: [-30, -32],
    startYaw: 0,
    checkpoints: [
      { x: -30, z: 16, radius: 5.2, label: 'AIRSIDE FUEL PUMP (HOLD)', kind: 'fuel', holdSeconds: 1.5 },
      { x: 24, z: -12, radius: 7.5, label: 'STARBOARD WING CLEARANCE', kind: 'waypoint', holdSeconds: 0 }
    ],
    movingTraffic: [
      { kind: 'car', color: 0xf2b729, mode: 'line', x1: -36, z1: -22, x2: 36, z2: -22, speed: 7.8 },
      { kind: 'car', color: 0xe63946, mode: 'line', x1: 36, z1: 34, x2: -36, z2: 34, speed: 7.0 }
    ],
    targetBay: { x: 0, z: 22, yaw: 0, width: 4.4, length: 9.0, requireReverse: true, label: 'JUMBO HOLD (REV)' },
    cones: [
      { x: -18, z: -2 }, { x: 18, z: -2 },
      { x: -3.8, z: 15 }, { x: 3.8, z: 15 }
    ],
    obstacles: [
      // Giant QT-747 Cargo Jet Hitboxes
      { x: 0, z: -2, w: 5.2, l: 22, h: 6.2, kind: 'invisible_collider' },
      { x: -12.5, z: -2, w: 15, l: 4.5, h: 3.4, kind: 'invisible_collider' },
      { x: 12.5, z: -2, w: 15, l: 4.5, h: 3.4, kind: 'invisible_collider' },
      // West Airside Fuel Pump + Ground Support Trucks
      { x: -37.5, z: 16, w: 2.6, l: 8.5, h: 2.8, kind: 'fuel_pump' },
      { x: -20, z: 22, w: 2.7, l: 7.4, h: 3.2, kind: 'parked_truck', color: 0xf2b729 },
      { x: 20, z: 22, w: 2.7, l: 7.4, h: 3.2, kind: 'parked_truck', color: 0x1b6fe5 }
    ]
  },

  // =========================================================================
  // JOB-23: MIDNIGHT FLYOVER ARTICULATED TRAILER HAUL
  // Hitch a 40ft Trailer, haul it UP & OVER the 3.6m Highway Overpass & park!
  // =========================================================================
  {
    id: 23,
    code: 'JOB-23',
    name: 'Midnight Flyover 40ft Trailer Haul',
    venue: 'overpass_bridge',
    venueLabel: 'INTERSTATE FLYOVER',
    difficulty: 'EXPERT',
    weather: 'night',
    parTime: 96,
    reward: 800,
    instruction: '1) HITCH 40FT TRAILER  →  2) HAUL OVER 3.6M FLYOVER  →  3) PARK FULL RIG',
    briefing: 'Heavy articulated night haul! Reverse to couple the 40ft blue freight trailer, climb the wide West Flyover Ramp at full 6×6 torque, sweep your entire articulated rig across the 3.6m overpass deck, descend East and park in the 18m Weigh Dock.',
    startPos: [-24, -18],
    startYaw: 0,
    surfaces: [
      { x: -24, z: 2, w: 12.0, l: 24, yaw: 0, yStart: 0, yEnd: 3.6, kind: 'concrete_ramp', guardrails: true },
      { x: 0, z: 25, w: 62, l: 22, yaw: 0, yStart: 3.6, yEnd: 3.6, kind: 'concrete_deck', guardrails: true },
      { x: 24, z: 2, w: 12.0, l: 24, yaw: 0, yStart: 0, yEnd: 3.6, kind: 'concrete_ramp', guardrails: true }
    ],
    hitchTrailer: {
      x: -24,
      z: -34,
      yaw: 0,
      width: 2.8,
      length: 9.2,
      color: 0x1b6fe5
    },
    checkpoints: [
      { x: 0, z: 25, y: 3.6, radius: 8.0, label: 'FLYOVER DECK MIDSPAN', kind: 'waypoint', holdSeconds: 0 }
    ],
    targetBay: { x: 24, z: -26, y: 0, yaw: Math.PI, width: 5.0, length: 18.0, label: 'FLYOVER RIG DOCK' },
    cones: [
      { x: -30, z: -12, y: 0 }, { x: -18, z: -12, y: 0 },
      { x: 19.5, z: -14, y: 0 }, { x: 28.5, z: -14, y: 0 }
    ],
    obstacles: [
      // Ground trucks flanking the 18m Flyover Rig Dock
      { x: 15.5, z: -26, y: 0, w: 3.0, l: 11.5, h: 3.2, yaw: Math.PI, kind: 'trailer', color: 0xe68a2e },
      { x: 32.5, z: -26, y: 0, w: 3.0, l: 11.5, h: 3.2, yaw: Math.PI, kind: 'trailer', color: 0x2a8a5e }
    ]
  },

  // =========================================================================
  // JOB-24: GRAND MASTER ARTICULATED S-TRACK EXAM
  // Hitch the 40ft Exam Trailer & run the Double-U Hairpin Circuit without cones!
  // =========================================================================
  {
    id: 24,
    code: 'JOB-24',
    name: 'Master Articulated S-Track Exam',
    venue: 'license_track',
    venueLabel: 'TRUCK DRIVING ACADEMY',
    difficulty: 'EXPERT',
    weather: 'sunset',
    parTime: 105,
    reward: 880,
    instruction: '1) HITCH 40FT EXAM TRAILER  →  2) RUN DOUBLE-U CIRCUIT  →  3) PARK FULL RIG',
    briefing: 'Class-A Articulated License Exam! Couple the yellow 40ft Exam Trailer, haul the full 18-meter rig cleanly around Hairpin Loop 1, weave through the Center S-Lane, round Hairpin Loop 2 and align in the 18m Grand Exam Box.',
    startPos: [-26, -18],
    startYaw: 0,
    hitchTrailer: {
      x: -26,
      z: -34,
      yaw: 0,
      width: 2.8,
      length: 9.2,
      color: 0xf2b729
    },
    checkpoints: [
      { x: -26, z: 24, radius: 7.5, label: 'HAIRPIN LOOP 1 (180°)', kind: 'waypoint', holdSeconds: 0 },
      { x: 0, z: -24, radius: 7.5, label: 'HAIRPIN LOOP 2 (180°)', kind: 'waypoint', holdSeconds: 0 }
    ],
    targetBay: { x: 26, z: 16, yaw: 0, width: 5.0, length: 18.0, label: 'GRAND EXAM BOX' },
    cones: [
      { x: -32, z: 4 }, { x: -20, z: 4 },
      { x: -6, z: 6 }, { x: 6, z: 6 },
      { x: -6, z: -8 }, { x: 6, z: -8 },
      { x: 21.5, z: 4 }, { x: 30.5, z: 4 }
    ],
    obstacles: [
      // Circuit spine dividers (shortened slightly for comfortable 40ft trailer swing!)
      { x: -13, z: -4, w: 2.2, l: 34, h: 1.4, kind: 'barrier' },
      { x: 13, z: 4, w: 2.2, l: 34, h: 1.4, kind: 'barrier' },
      // Exam box flanking barriers
      { x: 19.5, z: 16, w: 1.4, l: 16, h: 1.2, kind: 'barrier' },
      { x: 32.5, z: 16, w: 1.4, l: 16, h: 1.2, kind: 'barrier' },
      { x: 26, z: 28, w: 13, l: 1.4, h: 1.2, kind: 'barrier' }
    ]
  },

  // =========================================================================
  // JOB-25: FINAL BOSS — INTERMODAL RAIL-PORT FULL SHIFT + 40FT TRAILER!
  // Hitch 40ft Trailer -> Weighbridge Scale -> Boom Gate -> Forklift -> Boss Dock!
  // =========================================================================
  {
    id: 25,
    code: 'JOB-25',
    name: 'FINAL BOSS: Intermodal Rail-Port Rig',
    venue: 'mega_depot',
    venueLabel: 'GRAND INTERMODAL RAIL-PORT',
    difficulty: 'EXPERT',
    weather: 'night',
    parTime: 118,
    reward: 1200,
    instruction: '1) HITCH 40FT TRAILER  →  2) WEIGHBRIDGE GATE  →  3) RAILHEAD MASTER DOCK!',
    briefing: 'The Ultimate QT-08 Finale! Reverse to hitch the red 40ft Intermodal Rail Trailer, pull your full articulated rig onto the Digital Weighbridge to open the automated Boom Gate, clear the patrolling yard forklift along the freight railcars and park cleanly in the 18m Railhead Boss Dock!',
    startPos: [-28, -14],
    startYaw: 0,
    hitchTrailer: {
      x: -28,
      z: -30,
      yaw: 0,
      width: 2.8,
      length: 9.2,
      color: 0xe63946
    },
    checkpoints: [
      { x: -28, z: 12, radius: 5.5, label: 'RAIL WEIGHBRIDGE (HOLD)', kind: 'weighbridge', holdSeconds: 1.5 },
      { x: 4, z: 30, radius: 7.5, label: 'FREIGHT RAIL SIDING', kind: 'waypoint', holdSeconds: 0 }
    ],
    boomGate: {
      x: -28,
      z: 22,
      w: 9.5,
      yaw: 0,
      opensAfterCheckpointIndex: 0
    },
    movingTraffic: [
      { kind: 'forklift', color: 0xf2b01e, mode: 'line', x1: -10, z1: 30, x2: 34, z2: 30, speed: 5.2 }
    ],
    targetBay: { x: 26, z: -12, yaw: Math.PI, width: 5.0, length: 18.0, label: 'RAILHEAD BOSS DOCK' },
    cones: [
      { x: -33, z: 2 }, { x: -23, z: 2 },
      { x: 21.5, z: 2 }, { x: 30.5, z: 2 }
    ],
    obstacles: [
      // Weighbridge Toll Booths & Security Divider
      { x: -36, z: 14, w: 3.4, l: 11, h: 3.6, kind: 'booth' },
      { x: -20, z: 14, w: 3.4, l: 11, h: 3.6, kind: 'booth' },
      { x: -8, z: 18, w: 18, l: 1.4, h: 1.2, kind: 'barrier' },
      // Center Intermodal Freight Containers
      { x: 0, z: -2, w: 3.2, l: 11.5, h: 3.0, kind: 'container', color: 0x1b6fe5 },
      { x: 0, z: -18, w: 3.2, l: 11.5, h: 3.0, kind: 'container', color: 0x2a8a5e },
      // Flanking Rigs at Railhead Boss Dock
      { x: 17.5, z: -12, w: 3.0, l: 12.0, h: 3.2, yaw: Math.PI, kind: 'trailer', color: 0xe68a2e },
      { x: 34.5, z: -12, w: 3.2, l: 12.0, h: 3.0, yaw: Math.PI, kind: 'container', color: 0x1b6fe5 }
    ]
  }
];
