import assert from 'node:assert/strict';
import { readFileSync, realpathSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
const root=fileURLToPath(new URL('../',import.meta.url));
const pkg=JSON.parse(readFileSync(resolve(root,'package.json'),'utf8'));
for(const platform of ['android','ios']) test('native platform pins patched Capacitor '+platform,()=>{
 assert.equal(pkg.dependencies['@capacitor/'+platform],'8.4.3');
 const installed=JSON.parse(readFileSync(resolve(root,'node_modules/@capacitor',platform,'package.json'),'utf8'));
 assert.equal(installed.version,'8.4.3');
});
test('Gradle resolves patched native platform rather than a stale pnpm path',()=>{
 const settings=readFileSync(resolve(root,'android/capacitor.settings.gradle'),'utf8');
 const path=settings.match(/project\(':capacitor-android'\)\.projectDir = new File\('([^']+)'\)/)?.[1];
 assert.ok(path,'Generated Capacitor Gradle project directory exists');
 const actual=realpathSync(resolve(root,'android',path));
 const manifest=JSON.parse(readFileSync(resolve(dirname(actual),'package.json'),'utf8'));
 assert.equal(manifest.version,'8.4.3','Native build must use patched Capacitor; package metadata alone is insufficient');
});
