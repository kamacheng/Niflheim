const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
test('standalone release keeps the v1 companion ID for in-place upgrades',()=>{
 const manifest=require('../manifest.json');
 assert.equal(manifest.id,'niflheim-companion');
 assert.equal(manifest.name,'Niflheim');
 assert.equal(manifest.author,'kamacheng');
 assert.equal(manifest.isDesktopOnly,true);
 assert.deepEqual(require('../dist/niflheim-companion/manifest.json'),manifest);
});
