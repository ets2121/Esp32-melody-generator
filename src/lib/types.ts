
export interface Note {
  name: string;
  midi: number;
  velocity: number;
  time: number;
  duration: number;
  ledBeat?: number;
}

export interface Track {
  name: string;
  notes: Note[];
  instrument: string;
  channel: number;
}

export interface ParsedMidi {
  tracks: Track[];
  bpm: number;
  ppq: number; // pulses per quarter, aka ticks per beat
}

export interface MidiData extends ParsedMidi {
  melodyTrackIndex: number;
}

export interface CodeGenerationOptions {
  useVibrato: boolean;
  fadeEffect: 'none' | 'in' | 'out' | 'both';
  fadeDuration: number;
  useDynamics: boolean;
  fadeSteps: number;
  minDutyCycle: number;
  maxDutyCycle: number;
  tempoMultiplier: number;
  wifiSsid?: string;
  wifiPassword?: string;
  gpioPin?: number;
  ledPin?: number;
  ledMinFreq?: number;
  ledMaxFreq?: number;
  ledMinBrightness?: number;
  ledMaxBrightness?: number;
}

export interface AdvancedCodeParts {
  fullIno: string;
  mainIno: string;
  headerFile: string;
  melodyArray: string;
}

export interface DuetCodeParts {
  fullIno: string;
  mainIno: string;
  headerFile: string;
  melody1Array: string;
  melody2Array: string;
}
