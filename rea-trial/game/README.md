# Dracula (1997) — REA clean-room browser reconstruction

    npm install
    npm run assets   # decodes /home/steven/drotr/.cd (needs python3) into public/assets
    npm run dev      # http://localhost:5173
    npm test; npm run typecheck; npm run build

Screens: main menu (Engage → Continue / New game), Load / Save (8 slots + autosave in localStorage), Options (7 sliders, as DRACULA.CFG),
Credits, Introduction (title art; the Smacker cinematic is not decoded), Council (province map, Training / Movements / Constructions /
Information / Administration panels, seal = end week), Battle (real-time, original sprites, select + right-click to move/attack).

What comes from the EXE and what is a design choice: see ../work/FORMATS.md.
