import type { OpeningDef } from '../schema';

/**
 * Starter repertoires the user can add with one click, then extend or replace.
 * Each PGN holds a main line plus the most common replies as variations.
 */
export const openings: OpeningDef[] = [
  {
    id: 'italian',
    name: 'Italian Game',
    eco: 'C50',
    color: 'white',
    levelIds: ['beginner', 'novice'],
    pgn: '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 (3... Nf6 4. d3 Be7 5. O-O O-O 6. Re1) 4. c3 Nf6 5. d3 d6 6. O-O O-O 7. Re1 a6 8. a4',
  },
  {
    id: 'london',
    name: 'London System',
    eco: 'D02',
    color: 'white',
    levelIds: ['novice', 'intermediate'],
    pgn: '1. d4 d5 (1... Nf6 2. Bf4 g6 3. Nf3 Bg7 4. e3 O-O 5. Be2 d6 6. h3) 2. Bf4 Nf6 3. e3 e6 (3... c5 4. c3 Nc6 5. Nd2 e6 6. Ngf3) 4. Nf3 c5 5. c3 Nc6 6. Nbd2 Bd6 7. Bg3 O-O 8. Bd3',
  },
  {
    id: 'ruy-lopez',
    name: 'Ruy Lopez',
    eco: 'C84',
    color: 'white',
    levelIds: ['intermediate', 'advanced', 'expert'],
    pgn: '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 (3... Nf6 4. O-O Nxe4 5. d4 Nd6 6. Bxc6 dxc6 7. dxe5 Nf5 8. Qxd8+ Kxd8) 4. Ba4 Nf6 5. O-O Be7 6. Re1 b5 7. Bb3 d6 (7... O-O 8. c3 d5 9. exd5 Nxd5 10. Nxe5 Nxe5 11. Rxe5) 8. c3 O-O 9. h3 Na5 10. Bc2 c5 11. d4',
  },
  {
    id: 'queens-gambit',
    name: "Queen's Gambit",
    eco: 'D35',
    color: 'white',
    levelIds: ['intermediate', 'advanced', 'expert'],
    pgn: '1. d4 d5 2. c4 e6 (2... dxc4 3. e3 Nf6 4. Bxc4 e6 5. Nf3 c5 6. O-O) (2... c6 3. Nf3 Nf6 4. Nc3 dxc4 5. a4 Bf5 6. e3) 3. Nc3 Nf6 4. cxd5 exd5 5. Bg5 Be7 6. e3 O-O 7. Bd3 Nbd7 8. Qc2 Re8 9. Nge2',
  },
  {
    id: 'scandinavian',
    name: 'Scandinavian Defence',
    eco: 'B01',
    color: 'black',
    levelIds: ['beginner', 'novice'],
    pgn: '1. e4 d5 2. exd5 Qxd5 3. Nc3 Qa5 4. d4 Nf6 5. Nf3 c6 6. Bc4 Bf5 7. Bd2 e6 8. O-O Bb4',
  },
  {
    id: 'caro-kann',
    name: 'Caro-Kann Defence',
    eco: 'B18',
    color: 'black',
    levelIds: ['novice', 'intermediate'],
    pgn: '1. e4 c6 2. d4 d5 3. Nc3 (3. e5 Bf5 4. Nf3 e6 5. Be2 c5 6. Be3 Nd7) (3. exd5 cxd5 4. Bd3 Nc6 5. c3 Nf6 6. Bf4 Bg4) 3... dxe4 4. Nxe4 Bf5 5. Ng3 Bg6 6. h4 h6 7. Nf3 Nd7 8. h5 Bh7 9. Bd3 Bxd3 10. Qxd3 e6',
  },
  {
    id: 'sicilian-najdorf',
    name: 'Sicilian Najdorf',
    eco: 'B90',
    color: 'black',
    levelIds: ['advanced', 'expert'],
    pgn: '1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6 6. Be3 (6. Bg5 e6 7. f4 Be7 8. Qf3 Qc7) (6. Be2 e5 7. Nb3 Be7 8. O-O O-O) 6... e5 7. Nb3 Be6 8. f3 Be7 9. Qd2 O-O 10. O-O-O Nbd7',
  },
  {
    id: 'qgd-simple',
    name: "Queen's Pawn: solid setup",
    eco: 'D00',
    color: 'black',
    levelIds: ['beginner'],
    pgn: '1. d4 d5 2. c4 (2. Bf4 Nf6 3. e3 e6 4. Nf3 Bd6) (2. Nf3 Nf6 3. e3 e6 4. Bd3 Be7) 2... e6 3. Nc3 Nf6 4. Nf3 Be7 5. Bg5 O-O 6. e3 Nbd7',
  },
  {
    id: 'qgd',
    name: "Queen's Gambit Declined",
    eco: 'D37',
    color: 'black',
    levelIds: ['novice', 'intermediate'],
    pgn: '1. d4 d5 2. c4 e6 3. Nc3 (3. Nf3 Nf6 4. g3 Be7 5. Bg2 O-O 6. O-O dxc4) 3... Nf6 4. Bg5 (4. cxd5 exd5 5. Bg5 c6 6. e3 Be7 7. Bd3 Nbd7) 4... Be7 5. e3 O-O 6. Nf3 h6 7. Bh4 b6',
  },
  {
    id: 'slav',
    name: 'Slav Defence',
    eco: 'D17',
    color: 'black',
    levelIds: ['intermediate', 'expert'],
    pgn: '1. d4 d5 2. c4 c6 3. Nf3 (3. cxd5 cxd5 4. Nc3 Nf6 5. Bf4 Nc6 6. e3 Bf5) 3... Nf6 4. Nc3 dxc4 5. a4 Bf5 6. e3 e6 7. Bxc4 Bb4 8. O-O O-O',
  },
  {
    id: 'kings-indian',
    name: "King's Indian Defence",
    eco: 'E97',
    color: 'black',
    levelIds: ['advanced', 'expert'],
    pgn: '1. d4 Nf6 2. c4 g6 3. Nc3 Bg7 4. e4 d6 5. Nf3 O-O 6. Be2 e5 7. O-O (7. d5 a5 8. Bg5 h6 9. Bh4 Na6) 7... Nc6 8. d5 Ne7 9. Ne1 Nd7 10. Be3 f5',
  },
];

export const openingById = new Map(openings.map((o) => [o.id, o]));
