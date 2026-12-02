// Numbers every service must agree on. Change them here only.
export const ZONES = ['A', 'B', 'C'];

export const WRITE_QUORUM = 2;       // replication: reply "saved" after 2 of 3 copies

export const EC_DATA = 5;            // erasure coding 5 + 4:
export const EC_PARITY = 4;          //   any 5 of the 9 pieces rebuild the part

// How many HLS segments go into one part.
// Real systems use ~100. We use 3 so a 20-second class video makes 2 parts.
export const SEGMENTS_PER_PART = 3;