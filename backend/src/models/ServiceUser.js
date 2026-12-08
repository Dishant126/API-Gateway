import mongoose from 'mongoose';

const serviceUserSchema = new mongoose.Schema(
  {
    fullName: {
      type: String,
      required: [true, 'Full name is required'],
      trim: true,
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
    },
    department: {
      type: String,
      default: 'Engineering',
      trim: true,
    },
    role: {
      type: String,
      enum: ['Member', 'Manager', 'Director', 'Contractor'],
      default: 'Member',
    },
    status: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active',
    },
  },
  { timestamps: true }
);

export const ServiceUser = mongoose.model('ServiceUser', serviceUserSchema);
