# **App Name**: MidiMelody

## Core Features:

- MIDI Upload and Parsing: Allows users to upload a MIDI file and parses its content to extract track and note data.
- Track and Event Display: Displays a table listing MIDI tracks with note events (Note_on_c, Note_off_c), notes, velocities, and timing information.
- Track Selection: Enables users to select a specific track from the MIDI file for further processing and code generation.
- ESP32 Buzzer Code Generation: Generates ESP32 buzzer code based on the selected MIDI track, converting MIDI notes to frequencies and velocities to intensity values, outputting the code in a downloadable .txt file.
- Melody Track Auto-Detection: Auto-detect the MIDI track that most likely contains the vocal melody (based on number and range of note events).
- Downloadable ESP32 Code: Offers a downloadable .txt file containing the ESP32 buzzer code for the selected track.
- Tick Conversion: Automatically converts ticks to milliseconds using BPM.

## Style Guidelines:

- Primary color: Dark slate gray (#2F4F4F) to create a sophisticated dark theme.
- Background color: Charcoal gray (#36454F) provides a muted, dark backdrop.
- Accent color: Teal (#008080) for interactive elements and highlights, ensuring readability against the dark background.
- Body and headline font: 'Roboto', a sans-serif font, for a modern and clean interface that is easily readable.
- Use white or light gray icons related to MIDI functions such as track selection, download, and playback for better visibility.
- Organize tracks in a tabular format for easy viewing with distinguishable headings using a light gray text on the dark background.
- Subtle animations when loading and processing MIDI files to provide visual feedback to the user, employing a fade-in effect.