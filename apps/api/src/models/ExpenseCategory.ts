import mongoose, { Schema, type Document, type Model } from 'mongoose';

export interface IExpenseCategory extends Document {
  _id: mongoose.Types.ObjectId;
  userId?: mongoose.Types.ObjectId;
  key: string;
  name: string;
  icon: string;
  color: string;
  isDefault: boolean;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const expenseCategorySchema = new Schema<IExpenseCategory>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', index: true },
    key: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true, maxlength: 50 },
    icon: { type: String, default: 'circle-dot' },
    color: { type: String, default: '#065F46' },
    isDefault: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true, collection: 'expense_categories' }
);

expenseCategorySchema.index({ userId: 1, key: 1 }, { unique: true });

export const ExpenseCategoryModel: Model<IExpenseCategory> =
  mongoose.models.ExpenseCategory ||
  mongoose.model<IExpenseCategory>('ExpenseCategory', expenseCategorySchema);
