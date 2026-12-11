const mongoose = require('mongoose');

// User-managed categories, replacing what used to be hardcoded enums.
// "type" here means which part of the app the category belongs to
// (expense categories, event categories, wishlist folders) — not to be
// confused with an Expense's personal/together type, which stays fixed.
const categorySchema = new mongoose.Schema(
  {
    household: { type: mongoose.Schema.Types.ObjectId, ref: 'Household', required: true },
    name: { type: String, required: true, trim: true },
    // 'todo' folders power the To-Do half of the Lists tab — same mechanics
    // as wishlist folders, just without prices/links on their items.
    scope: { type: String, enum: ['expense', 'event', 'wishlist', 'todo'], required: true },
    // Wishlist/todo folders can nest via parent; null = root.
    // Other scopes never set this.
    parent: { type: mongoose.Schema.Types.ObjectId, ref: 'Category', default: null },
    // Manual sort position among sibling folders.
    order: { type: Number, default: 0 },
    // How a list looks and sorts in the redesigned Lists tab. Stored here, not
    // on a phone, so both people see the same list in the same colour. The
    // icon is a drawing key the app knows ("basket", "home"); null means the
    // app guesses one from the name, as it does for expense categories.
    icon: { type: String, default: null },
    color: { type: String, default: null },
    sortBy: { type: String, enum: ['manual', 'price'], default: 'manual' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

// Names must be unique among siblings WITHIN a household (same scope + same
// parent). Household must lead the key — without it, one household naming a
// category "Groceries" would block every other household from doing the same.
categorySchema.index({ household: 1, scope: 1, parent: 1, name: 1 }, { unique: true });

module.exports = mongoose.model('Category', categorySchema);
