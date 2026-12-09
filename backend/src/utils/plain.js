// Lists read with `.lean()`, made to look exactly like the documents they
// replace.
//
// A lean read hands back the driver's plain objects instead of building a
// Mongoose document for each record — which, for the full expense history the
// app reads on Money, is most of the time the route spends after the database
// has answered. What a document did and a plain object does not: fill in the
// schema's defaults for fields a record was saved without. A record from
// before `currency` existed came back as RSD; lean, it would come back with no
// currency at all, and every figure that groups by currency would move.
// `applyDefaults` is Mongoose's own code for exactly that, so the two agree.
//
// Only for reads that select whole documents: with a projection it would add
// defaults for fields that were deliberately left out.
function withDefaults(Model, docs) {
  for (const doc of docs) Model.applyDefaults(doc);
  return docs;
}

module.exports = { withDefaults };
