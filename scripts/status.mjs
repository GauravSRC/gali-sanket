import {execFileSync} from 'node:child_process'
import {existsSync,writeFileSync} from 'node:fs'
const git=(...a)=>execFileSync('git',a,{encoding:'utf8'}).trim()
const sha=git('rev-parse','--verify','--quiet','HEAD^{commit}') || ''
const count=Number(git('rev-list','--count','HEAD'))
const mode=process.argv[2]
console.log({sha,count,remaining:23-count,node:process.version})
if(mode==='guard' && count>=23)throw Error('23 commits reached')
if(mode!=='guard'){
 console.log('Local environment file present',existsSync('.env.local'),'Python environment',existsSync('.venv'))
 if(process.versions.node.split('.')[0]!=='22')console.warn('Use Node 22.14+ (22.x)')
 if(mode==='handoff'){const note='GALI_REPO_COMMIT='+sha+'\nFollow docs/MANUAL_STEPS.md. Verify the public branch contains this commit.\n';writeFileSync('handoff.local',note);console.log(note)}
}
