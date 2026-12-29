import mongoose from 'mongoose';

const { Schema, model } = mongoose;
const ref = (to) => ({ type: Schema.Types.ObjectId, ref: to });

export const ROLES = ['viewer', 'member', 'admin', 'owner'];
export const PRIORITIES = ['none', 'low', 'medium', 'high', 'urgent'];
export const COLORS = ['marigold', 'coral', 'sky', 'lilac', 'leaf', 'rose', 'teal', 'slate'];
export const COVERS = ['pine', 'marigold', 'coral', 'sky', 'lilac', 'rose'];

const userSchema = new Schema(
  {
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true, lowercase: true },
    passwordHash: { type: String, required: true, select: false },
    color: { type: String, enum: COLORS, default: 'marigold' },
    demoKey: { type: String, default: null },
  },
  { timestamps: true },
);

const boardSchema = new Schema(
  {
    name: { type: String, required: true },
    description: { type: String, default: '' },
    cover: { type: String, enum: COVERS, default: 'pine' },
    members: [{ _id: false, user: ref('User'), role: { type: String, enum: ROLES } }],
    lists: [{ title: String, wipLimit: { type: Number, default: 0 }, isDone: { type: Boolean, default: false } }],
    labels: [{ name: String, color: { type: String, enum: COLORS } }],
    starredBy: [ref('User')],
    inviteCode: { type: String, index: true },
  },
  { timestamps: true },
);
boardSchema.index({ 'members.user': 1 });

const cardSchema = new Schema(
  {
    board: { ...ref('Board'), required: true },
    list: { type: Schema.Types.ObjectId, required: true },
    position: { type: Number, required: true },
    title: { type: String, required: true },
    description: { type: String, default: '' },
    // Goes up only when the title or description changes, so that two people
    // editing the same text are caught while moves and labels never conflict.
    textVersion: { type: Number, default: 1 },
    priority: { type: String, enum: PRIORITIES, default: 'none' },
    dueDate: { type: Date, default: null },
    labels: [Schema.Types.ObjectId],
    assignees: [ref('User')],
    checklist: [{ text: String, done: { type: Boolean, default: false } }],
    commentCount: { type: Number, default: 0 },
    completedAt: { type: Date, default: null },
    archived: { type: Boolean, default: false },
    createdBy: ref('User'),
  },
  { timestamps: true },
);
cardSchema.index({ board: 1, archived: 1, list: 1, position: 1 });
cardSchema.index({ assignees: 1 });

const commentSchema = new Schema(
  { board: ref('Board'), card: { ...ref('Card'), index: true }, author: ref('User'), text: String },
  { timestamps: true },
);

const activitySchema = new Schema(
  { board: ref('Board'), card: ref('Card'), actor: ref('User'), text: String },
  { timestamps: true },
);
activitySchema.index({ board: 1, createdAt: -1 });

const notificationSchema = new Schema(
  {
    user: ref('User'),
    actor: ref('User'),
    board: ref('Board'),
    card: ref('Card'),
    text: String,
    read: { type: Boolean, default: false },
  },
  { timestamps: true },
);
notificationSchema.index({ user: 1, createdAt: -1 });

export const User = model('User', userSchema);
export const Board = model('Board', boardSchema);
export const Card = model('Card', cardSchema);
export const Comment = model('Comment', commentSchema);
export const Activity = model('Activity', activitySchema);
export const Notification = model('Notification', notificationSchema);
