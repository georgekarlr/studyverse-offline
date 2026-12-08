import test from 'node:test';
import assert from 'node:assert/strict';
import {CANONICAL_SEED_FIXTURE} from '../../data/seedStudySet';
import {projectPublicGameItem} from '../localHtmlModuleSdk';
import {buildSessionGameAiPrompt,buildStudyItemJsonAiPrompt} from '../aiPromptGuide';
import {createSessionSampleQueue,createSessionStarter} from './sessionAuthoring';
import {createSessionController} from './sessionController';
import {ACTIVE_STUDY_ITEM_TYPES} from '../../types/study';

test('all active types project public-only payloads; session starter and game prompt contain no canonical grading data',()=>{
  for(const original of CANONICAL_SEED_FIXTURE.items){
    const item=structuredClone(original);
    Object.assign(item.answer_key,{private_probe:'PRIVATE_KEY_SENTINEL'});
    Object.assign(item.content,{private_probe:'PRIVATE_CONTENT_SENTINEL'});
    const publicItem=projectPublicGameItem(item);
    assert.deepEqual(Object.keys(publicItem).sort(),['content','item_type']);
    assert.doesNotMatch(JSON.stringify(publicItem),/answer_key|PRIVATE_KEY_SENTINEL|PRIVATE_CONTENT_SENTINEL/);
    if(item.item_type==='flashcard')assert.equal((publicItem.content as typeof item.content).back,item.content.back);
  }
  const queue=createSessionSampleQueue(ACTIVE_STUDY_ITEM_TYPES);
  for(const q of queue)Object.assign(q.item.data.answer_key,{private_probe:'PRIVATE_KEY_SENTINEL'});
  const c=createSessionController({queue,supportedTypes:ACTIVE_STUDY_ITEM_TYPES,moduleName:'Preview',token:'t',checkMode:'review_at_end',now:()=>0});
  for(let i=0;i<queue.length;i++){
    c.navigate(i);const state=c.getState();
    assert.equal(state.feedback,null);assert.doesNotMatch(JSON.stringify(state),/answer_key|PRIVATE_KEY_SENTINEL|preview-\d/);
  }
  const starter=createSessionStarter(ACTIVE_STUDY_ITEM_TYPES);
  assert.doesNotMatch(JSON.stringify(starter),/answer_key|PRIVATE_KEY_SENTINEL/);
  const prompt=buildSessionGameAiPrompt({framework:'vanilla',supportedTypes:ACTIVE_STUDY_ITEM_TYPES});
  assert.match(prompt,/renderSession\(ctx\)/);
  assert.match(prompt,/window\.StudyVerseAssets/);
  assert.match(prompt,/getModelData/);
  assert.match(prompt,/ctx\.submit\(answer, state\.revision\)/);
  assert.match(prompt,/Review at End: feedback remains null/);
  assert.match(prompt,/Never request, embed, reconstruct or forward answer_key/);
  for(const t of ACTIVE_STUDY_ITEM_TYPES)assert.ok(prompt.includes('('+t+')'));
  assert.doesNotMatch(prompt,/"answer_key"\s*:|"correct_choice_id"\s*:|PRIVATE_KEY_SENTINEL/);
  const reactPrompt=buildSessionGameAiPrompt({framework:'react',supportedTypes:['flashcard','multiple_choice']});
  assert.match(reactPrompt,/SessionGame\(\{ state, submit/);
  assert.match(reactPrompt,/submit\(answer, state.revision\)/);
  assert.doesNotMatch(reactPrompt,/"answer_key"\s*:/);
  const canvasPrompt=buildSessionGameAiPrompt({framework:'canvas2d',supportedTypes:['flashcard','multiple_choice']});
  assert.match(canvasPrompt,/ctx\.onFrame/);assert.match(canvasPrompt,/ctx\.getViewport/);assert.match(canvasPrompt,/pointercancel/);assert.doesNotMatch(canvasPrompt,/"answer_key"\s*:/);
  const elementPrompt=buildSessionGameAiPrompt({framework:'web_components',supportedTypes:['flashcard','multiple_choice']});
  assert.match(elementPrompt,/StudySessionElement extends HTMLElement/);assert.match(elementPrompt,/this\.ctx\.submit\(answer, state.revision\)/);assert.match(elementPrompt,/disconnectedCallback/);assert.doesNotMatch(elementPrompt,/"answer_key"\s*:/);
  assert.throws(()=>buildSessionGameAiPrompt({framework:'unsupported' as 'vanilla',supportedTypes:['flashcard']}),/verified session adapter/);
  const studyPrompt=buildStudyItemJsonAiPrompt({selectedTypes:['multiple_choice']});
  assert.match(studyPrompt,/"answer_key"\s*:/);
});
