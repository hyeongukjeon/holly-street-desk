import { readFileSync, writeFileSync } from 'node:fs';
import { api } from './env.mjs';
const ids = JSON.parse(readFileSync(new URL('../data/jsm-ids.json', import.meta.url)));
const WHERE = 'Tell us where: the ID on the sticker (like BEN-C2-01), a map link, or the street and nearest building. A photo helps.';
const TYPES = [
  ['Damage', 'Something is broken: bench, bin, light pole, paving, tree.'],
  ['Graffiti', 'Tags or spray paint on walls, shutters, benches or boxes.'],
  ['Litter', 'Overflowing bins, dumped trash, bags left on the street.'],
  ['Lighting', 'A streetlight is out or flickering.'],
  ['Seating & Shade', 'Not enough places to sit, or no shade where people wait.'],
  ['Other', 'Anything else about the street: safety, signs, trip hazards.'],
];
const existing = (await api('GET', `/rest/servicedeskapi/servicedesk/${ids.serviceDeskId}/requesttype?limit=100`)).values;
const out = {};
for (const [name, description] of TYPES) {
  let rt = existing.find((r) => r.name === name);
  if (!rt) rt = await api('POST', `/rest/servicedeskapi/servicedesk/${ids.serviceDeskId}/requesttype`, { issueTypeId: '10017', name, description, helpText: WHERE });
  out[name] = rt.id;
  const f = await api('GET', `/rest/servicedeskapi/servicedesk/${ids.serviceDeskId}/requesttype/${rt.id}/field`);
  console.log(name, rt.id, f.requestTypeFields.map((x) => x.fieldId).join(','));
}
ids.categoryRequestTypes = out;
writeFileSync(new URL('../data/jsm-ids.json', import.meta.url), JSON.stringify(ids, null, 1));
