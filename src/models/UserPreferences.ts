import mongoose, { Document, Schema } from 'mongoose';

export type SidebarPreference = 'expanded' | 'collapsed';
export type EditorTabSize = 2 | 4;
export type DailyGoalMinutes = 15 | 30 | 45 | 60 | 90;

export interface IUserPreferences extends Document {
  userId: string;
  editor: {
    fontSize: number;
    tabSize: EditorTabSize;
    wordWrap: boolean;
    lineNumbers: boolean;
    minimap: boolean;
    autoSave: boolean;
    antiBoredomBreaks: boolean;
  };
  notifications: {
    validationToasts: boolean;
    conceptCheckReminders: boolean;
    mentorReplyAlerts: boolean;
    streakReminders: boolean;
    weeklyDigest: boolean;
  };
  learning: {
    dailyGoalMinutes: DailyGoalMinutes;
    weeklyXpTarget: number;
  };
  appearance: {
    sidebarDefault: SidebarPreference;
  };
  profile: {
    displayName?: string;
    title?: string;
    skills: string[];
  };
  updatedAt?: Date;
  createdAt?: Date;
}

const UserPreferencesSchema = new Schema<IUserPreferences>(
  {
    userId: { type: String, required: true, unique: true, index: true },
    editor: {
      fontSize: { type: Number, default: 13, min: 12, max: 20 },
      tabSize: { type: Number, enum: [2, 4], default: 2 },
      wordWrap: { type: Boolean, default: true },
      lineNumbers: { type: Boolean, default: true },
      minimap: { type: Boolean, default: false },
      autoSave: { type: Boolean, default: true },
      antiBoredomBreaks: { type: Boolean, default: true },
    },
    notifications: {
      validationToasts: { type: Boolean, default: true },
      conceptCheckReminders: { type: Boolean, default: true },
      mentorReplyAlerts: { type: Boolean, default: true },
      streakReminders: { type: Boolean, default: true },
      weeklyDigest: { type: Boolean, default: false },
    },
    learning: {
      dailyGoalMinutes: { type: Number, enum: [15, 30, 45, 60, 90], default: 30 },
      weeklyXpTarget: { type: Number, default: 500, min: 100, max: 5000 },
    },
    appearance: {
      sidebarDefault: { type: String, enum: ['expanded', 'collapsed'], default: 'expanded' },
    },
    profile: {
      displayName: { type: String, trim: true, maxlength: 120 },
      title: { type: String, trim: true, maxlength: 120 },
      skills: { type: [String], default: [] },
    },
  },
  { timestamps: true }
);

export const UserPreferences = mongoose.model<IUserPreferences>(
  'UserPreferences',
  UserPreferencesSchema
);
