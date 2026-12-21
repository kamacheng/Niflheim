const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
test('companion identity matches its Niflheim theme without the legacy id',()=>{
 const manifest=require('../manifest.json');
 assert.equal(manifest.id,'niflheim-companion');
 assert.equal(manifest.name,'Niflheim Companion');
 assert.equal(manifest.author,'kamacheng');
 assert.equal(path.basename(path.resolve(__dirname,'..')),manifest.id);
});
