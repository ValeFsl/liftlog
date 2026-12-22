// Shared constants: muscle groups, equipment, exercise types, set types.

export const APP_NAME = 'LiftLog';

export const MUSCLES = [
  'Abdominals', 'Abductors', 'Adductors', 'Biceps', 'Calves', 'Cardio', 'Chest', 'Forearms',
  'Full Body', 'Glutes', 'Hamstrings', 'Lats', 'Lower Back', 'Neck', 'Quadriceps',
  'Shoulders', 'Front Delts', 'Side Delts', 'Rear Delts', 'Traps', 'Triceps', 'Upper Back', 'Other',
];

// Parts of a bigger muscle group. The group itself stays valid: custom exercises and backups from
// before version 1.2.0 use "Shoulders", and some exercises train all three parts.
export const MUSCLE_GROUP = { 'Front Delts': 'Shoulders', 'Side Delts': 'Shoulders', 'Rear Delts': 'Shoulders' };

// Does muscle `m` count when the user asks for `wanted`? "Shoulders" includes all three parts.
export const muscleMatches = (m, wanted) => m === wanted || MUSCLE_GROUP[m] === wanted;

export const EQUIPMENT = [
  'None', 'Barbell', 'Dumbbell', 'Kettlebell', 'Machine', 'Cable', 'Plate',
  'Resistance Band', 'Suspension', 'Other',
];

// Exercise types decide which input fields a set has.
// fields: order of input columns. weightLabel: column header for the weight field.
export const TYPES = {
  weight_reps:         { label: 'Weight & Reps',        fields: ['weight', 'reps'],        weightLabel: 'KG' },
  reps_only:           { label: 'Bodyweight Reps',      fields: ['reps'] },
  weighted_bodyweight: { label: 'Weighted Bodyweight',  fields: ['weight', 'reps'],        weightLabel: '+KG' },
  assisted_bodyweight: { label: 'Assisted Bodyweight',  fields: ['weight', 'reps'],        weightLabel: '-KG' },
  duration:            { label: 'Duration',             fields: ['duration'] },
  distance_duration:   { label: 'Distance & Duration',  fields: ['distance', 'duration'] },
};

// Which fields must be filled before a set can be checked off.
export const REQUIRED = {
  weight_reps: ['weight', 'reps'],
  reps_only: ['reps'],
  weighted_bodyweight: ['reps'],
  assisted_bodyweight: ['reps'],
  duration: ['duration'],
  distance_duration: ['distance', 'duration'],
};

// Types whose sets count towards volume (kg × reps).
export const VOLUME_TYPES = new Set(['weight_reps', 'weighted_bodyweight']);

export const FIELD_LABELS = { weight: 'KG', reps: 'REPS', duration: 'TIME', distance: 'KM' };

export const SET_TYPES = {
  warmup:  { label: 'Warm-up Set', short: 'W' },
  normal:  { label: 'Normal Set',  short: '' },
  failure: { label: 'Failure Set', short: 'F' },
  drop:    { label: 'Drop Set',    short: 'D' },
};

// Personal record metrics per exercise type.
export const PR_METRICS = {
  weight_reps: ['weight', 'e1rm', 'volume', 'reps'],
  weighted_bodyweight: ['weight', 'e1rm', 'volume', 'reps'],
  reps_only: ['reps'],
  assisted_bodyweight: ['reps'],
  duration: ['duration'],
  distance_duration: ['distance', 'duration'],
};

export const PR_LABELS = {
  weight: 'Heaviest weight',
  e1rm: 'Best est. 1RM',
  volume: 'Best set volume',
  reps: 'Most reps',
  duration: 'Longest duration',
  distance: 'Longest distance',
};

export const SUPERSET_COLORS = ['#A78BFA', '#F59E0B', '#2DD4BF', '#F472B6', '#84CC16', '#FB7185'];

export const REST_OPTIONS = [0, 15, 30, 45, 60, 75, 90, 105, 120, 150, 180, 210, 240, 300];

export const RPE_VALUES = [6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10];

export const BODY_FIELDS = [
  { key: 'weight', label: 'Body weight', unit: 'kg' },
  { key: 'waist',  label: 'Waist',       unit: 'cm' },
  { key: 'chest',  label: 'Chest',       unit: 'cm' },
  { key: 'arms',   label: 'Arms',        unit: 'cm' },
  { key: 'thighs', label: 'Thighs',      unit: 'cm' },
  { key: 'hips',   label: 'Hips',        unit: 'cm' },
];

export const DEFAULT_SETTINGS = {
  restDefault: 90,     // seconds
  weeklyGoal: 3,       // workouts per week
  sound: true,         // beep when the rest timer ends
  wakeLock: true,      // keep screen on during a workout
  interval: { work: 30, rest: 30, rounds: 10 }, // last used interval timer
};
