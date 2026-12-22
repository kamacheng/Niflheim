const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
test('standalone release uses the unified niflheim ID',()=>{
 const manifest=require('../manifest.json');
 assert.equal(manifest.id,'niflheim');
 assert.equal(manifest.name,'Niflheim');
 assert.equal(manifest.author,'kamacheng');
 assert.equal(manifest.isDesktopOnly,true);
 assert.deepEqual(require('../dist/niflheim/manifest.json'),manifest);
});
