import rrule from '../../known-good/node_modules/rrule/dist/es5/rrule.js';
const { RRule } = rrule;
// Mistake: the caller's count replaces the COUNT inside the rule, so a rule that ends after 2 dates never ends.
export const expandRule = ({ rule, start, count }) => new RRule({ ...RRule.parseString(rule), dtstart: new Date(start), count }).all().map((d) => d.toISOString().slice(0, 10));
