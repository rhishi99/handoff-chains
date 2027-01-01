import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('..',import.meta.url));
const read=rel=>readFileSync(join(root,rel),'utf8');
const readJson=rel=>JSON.parse(read(rel));

function findJsonFiles(dir){
  const files=[];
  for(const entry of readdirSync(join(root,dir),{withFileTypes:true})){
    const rel=join(dir,entry.name);
    if(entry.isDirectory())files.push(...findJsonFiles(rel));
    else if(entry.name.endsWith('.json'))files.push(rel);
  }
  return files;
}

test('package, lockfile, plugin manifests, changelog and distribution docs share one version',()=>{
  const pkg=readJson('package.json');
  const version=pkg.version;
  assert.match(version,/^\d+\.\d+\.\d+$/);

  const lock=readJson('package-lock.json');
  assert.equal(lock.version,version,'package-lock.json version');
  assert.equal(lock.packages[''].version,version,'package-lock.json packages[""].version');

  const manifests=['.claude-plugin','.agents','plugins'].flatMap(findJsonFiles);
  let versioned=0;
  for(const rel of manifests){
    const data=readJson(rel);
    if('version' in data){
      versioned++;
      assert.equal(data.version,version,rel);
    }
  }
  assert.ok(versioned>=2,'expected plugin manifests with version');

  const changelog=read('CHANGELOG.md');
  const headings=changelog.match(/^## .+$/gm)||[];
  assert.ok(headings.length>0,'CHANGELOG.md has release headings');
  assert.ok(
    headings[0]===`## ${version}`||headings[0].startsWith(`## ${version} `),
    `expected top CHANGELOG.md heading to start with "## ${version}", got "${headings[0]}"`,
  );

  const dist=read('docs/DISTRIBUTION.md');
  const tarballs=dist.match(/handoff-chains-\d+\.\d+\.\d+\.tgz/g)||[];
  assert.ok(tarballs.length>0,'docs/DISTRIBUTION.md references versioned tarball');
  for(const t of tarballs)assert.equal(t,`handoff-chains-${version}.tgz`,'docs/DISTRIBUTION.md tarball');
});
