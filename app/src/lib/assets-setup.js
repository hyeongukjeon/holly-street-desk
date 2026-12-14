// Creates (idempotently) the "Holly Street Desk" Assets schema and loads blocks + street assets into it.
// `assets(method, path, body)` calls the Assets REST API relative to /jsm/assets/workspace/{id}/v1,
// so the same code runs from a local script (basic auth) or a Forge function (requestJira).

export const SCHEMA_KEY = 'HSD';
export const SCHEMA_NAME = 'Holly Street Desk';

const TEXT = 0, INTEGER = 1, DOUBLE = 3, SELECT = 10;
const ASSET_TYPES = ['Bench', 'Streetlight', 'Trash Bin', 'Tree', 'Plaza Zone'];

const BLOCK_ATTRS = [
  { name: 'Code', defaultTypeId: TEXT },
  { name: 'Street', defaultTypeId: TEXT },
  { name: 'Street (Korean)', defaultTypeId: TEXT },
  { name: 'Area m2', defaultTypeId: INTEGER },
  { name: 'Centroid', defaultTypeId: TEXT, description: 'lat,lon' },
  { name: 'Crew', defaultTypeId: TEXT },
];
const ASSET_ATTRS = (blockTypeId, refTypeId) => [
  { name: 'Asset Type', defaultTypeId: SELECT, options: ASSET_TYPES.join(',') },
  { name: 'Block', type: 1, typeValue: String(blockTypeId), additionalValue: String(refTypeId) },
  { name: 'Latitude', defaultTypeId: DOUBLE },
  { name: 'Longitude', defaultTypeId: DOUBLE },
  { name: 'Installed Year', defaultTypeId: INTEGER },
  { name: 'Shade', defaultTypeId: TEXT },
];

async function ensureSchema(assets) {
  const list = await assets('GET', '/objectschema/list?maxResults=200');
  const found = (list.values || []).find((s) => s.objectSchemaKey === SCHEMA_KEY);
  if (found) return found;
  return assets('POST', '/objectschema/create', {
    name: SCHEMA_NAME,
    objectSchemaKey: SCHEMA_KEY,
    description: 'Street blocks and street assets',
  });
}

async function iconId(assets, names) {
  const icons = await assets('GET', '/icon/global');
  for (const n of names) {
    const hit = icons.find((i) => i.name.toLowerCase() === n.toLowerCase()) || icons.find((i) => i.name.toLowerCase().includes(n.toLowerCase()));
    if (hit) return hit.id;
  }
  return icons[0].id;
}

async function ensureType(assets, schemaId, name, icons, description) {
  const types = await assets('GET', `/objectschema/${schemaId}/objecttypes/flat`);
  const found = types.find((t) => t.name === name);
  if (found) return found;
  return assets('POST', '/objecttype/create', { name, description, iconId: await iconId(assets, icons), objectSchemaId: String(schemaId) });
}

async function ensureAttrs(assets, typeId, wanted) {
  let attrs = await assets('GET', `/objecttype/${typeId}/attributes`);
  for (const w of wanted) {
    if (attrs.some((a) => a.name === w.name)) continue;
    await assets('POST', `/objecttypeattribute/${typeId}`, { type: 0, ...w });
  }
  attrs = await assets('GET', `/objecttype/${typeId}/attributes`);
  return Object.fromEntries(attrs.map((a) => [a.name, a.id]));
}

const attr = (id, value) => ({ objectTypeAttributeId: String(id), objectAttributeValues: [{ value: String(value) }] });

/**
 * @returns {{schemaId, blockTypeId, assetTypeId, blocks: Object<code, objectKey>, assets: Object<assetKey, objectKey>, created}}
 */
export async function setupAssets(assets, district, { crewFor, log = () => {} } = {}) {
  const schema = await ensureSchema(assets);
  log(`schema ${schema.objectSchemaKey} id=${schema.id}`);
  const blockType = await ensureType(assets, schema.id, 'Street Block', ['location', 'building', 'office'], 'A city block bounded by streets');
  const assetType = await ensureType(assets, schema.id, 'Street Asset', ['tool', 'hardware', 'server', 'asset'], 'Bench, streetlight, bin, tree or plaza zone');
  const refTypes = await assets('GET', '/config/referencetype');
  const refId = (refTypes.find((r) => /location|reference|link/i.test(r.name)) || refTypes[0]).id;
  const bA = await ensureAttrs(assets, blockType.id, BLOCK_ATTRS);
  const aA = await ensureAttrs(assets, assetType.id, ASSET_ATTRS(blockType.id, refId));
  log(`types block=${blockType.id} asset=${assetType.id}`);

  // Blocks (scoped to this schema by object type id)
  const haveBlocks = await existingObjectsByType(assets, blockType.id);
  const blockKeys = {};
  let created = 0;
  for (const b of district.blocks) {
    const label = `${b.code} ${b.street}`;
    let obj = haveBlocks.get(label);
    if (!obj) {
      obj = await assets('POST', '/object/create', {
        objectTypeId: String(blockType.id),
        attributes: [
          attr(bA.Name, label), attr(bA.Code, b.code), attr(bA.Street, b.street), attr(bA['Street (Korean)'], b.streetKo),
          attr(bA['Area m2'], b.areaM2), attr(bA.Centroid, `${b.centroid[1]},${b.centroid[0]}`),
          ...(crewFor ? [attr(bA.Crew, crewFor('Damage', b.code))] : []),
        ],
      });
      created++;
    }
    blockKeys[b.code] = { id: obj.id, objectKey: obj.objectKey };
  }
  log(`blocks ready (${created} new)`);

  const haveAssets = await existingObjectsByType(assets, assetType.id);
  const assetKeys = {};
  created = 0;
  for (const a of district.assets) {
    let obj = haveAssets.get(a.key);
    if (!obj) {
      obj = await assets('POST', '/object/create', {
        objectTypeId: String(assetType.id),
        attributes: [
          attr(aA.Name, a.key), attr(aA['Asset Type'], a.type), attr(aA.Block, blockKeys[a.block].objectKey),
          attr(aA.Latitude, a.lonlat[1]), attr(aA.Longitude, a.lonlat[0]), attr(aA['Installed Year'], a.installedYear),
          ...(a.shade ? [attr(aA.Shade, a.shade)] : []),
        ],
      });
      created++;
    }
    assetKeys[a.key] = { id: obj.id, objectKey: obj.objectKey };
  }
  log(`assets ready (${created} new)`);
  return { schemaId: schema.id, blockTypeId: blockType.id, assetTypeId: assetType.id, blocks: blockKeys, assets: assetKeys };
}

async function existingObjectsByType(assets, typeId) {
  const out = new Map();
  for (let startAt = 0; ; startAt += 100) {
    const page = await assets('POST', `/object/aql?startAt=${startAt}&maxResults=100&includeAttributes=false`, { qlQuery: `objectTypeId = ${typeId}` });
    const vals = page.values || [];
    for (const o of vals) out.set(o.label, o);
    if (vals.length < 100) break;
  }
  return out;
}

