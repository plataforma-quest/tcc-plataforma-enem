const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID, randomBytes, createHash } = require('node:crypto');
const { once } = require('node:events');
const path = require('node:path');
const { PrismaClient } = require('@prisma/client');
const { createApp } = require('../dist/app');
const { studyDay, addDays } = require('../dist/lib/study-time');

test('study mode and social features preserve ownership, privacy and reward integrity', { skip: !process.env.TEST_DATABASE_URL, timeout: 90000 }, async t => {
  const url=process.env.TEST_DATABASE_URL;assert.ok(new URL(url).pathname.endsWith('_test'));
  const db=new PrismaClient({datasources:{db:{url}}}), users=[], questions=[], sims=[];
  const config={databaseUrl:url,production:false,origin:'http://localhost:3333',port:3333,sessionDays:7,mediaDir:path.resolve('storage/media')};
  const server=createApp(db,config).listen(0,'127.0.0.1');await once(server,'listening');const base=`http://127.0.0.1:${server.address().port}/api/v1`;
  async function client(){const user=await db.user.create({data:{name:'Estudante '+users.length,email:randomUUID()+'@example.com',passwordHash:'unused'}});users.push(user.id);const token=randomBytes(32).toString('hex'),csrf=randomBytes(32).toString('hex');await db.session.create({data:{userId:user.id,tokenHash:createHash('sha256').update(token).digest('hex'),csrfToken:csrf,expiresAt:new Date(Date.now()+600000)}});return {id:user.id,cookie:'enem_session='+token,csrf};}
  async function call(c,endpoint,method='GET',body,extra={}){const response=await fetch(base+endpoint,{method,headers:{...(c?{Cookie:c.cookie,'X-CSRF-Token':c.csrf}:{}),...(method!=='GET'?{'Content-Type':'application/json'}:{}),...extra},...(body===undefined?{}:{body:JSON.stringify(body)})});return {status:response.status,data:response.status===204?null:await response.json()};}
  async function ok(c,endpoint,method='GET',body){const r=await call(c,endpoint,method,body);assert.ok(r.status<300,JSON.stringify(r));return r.data;}
  t.after(async()=>{server.close();await once(server,'close');await db.simuladoAnswer.deleteMany({where:{simuladoId:{in:sims}}});await db.simuladoAttempt.deleteMany({where:{simuladoId:{in:sims}}});await db.simuladoItem.deleteMany({where:{simuladoId:{in:sims}}});await db.simulado.deleteMany({where:{id:{in:sims}}});await db.user.deleteMany({where:{id:{in:users}}});await db.question.deleteMany({where:{id:{in:questions}}});await db.$disconnect();});
  const a=await client(),b=await client(),c=await client();
  const content={title:'Questão de estudo',context:'Qual alternativa representa o resultado?',introduction:null,files:[],alternatives:['A','B','C','D','E'].map(letter=>({letter,text:letter,file:null}))};
  for(let i=0;i<12;i++){const q=await db.question.create({data:{statement:content.context,options:content.alternatives,content,correctKey:'B',area:'MATEMATICA',provider:'enem-dev',year:2097,language:'none',isAvailable:true,externalKey:'social-test:'+randomUUID(),externalIndex:i+1}});questions.push(q.id);}
  let meA,meB,agora;
  await t.test('requires authentication and CSRF, validates settings and defaults to private',async()=>{
    assert.equal((await call(null,'/social/me')).status,401);meA=await ok(a,'/social/me');meB=await ok(b,'/social/me');assert.equal(meA.visibility,'PRIVATE');assert.equal(meA.shareXp,false);
    assert.equal((await call(a,'/social/me','PATCH',{shareXp:true},{'X-CSRF-Token':''})).status,403);
    assert.equal((await call(a,'/social/me','PATCH',{role:'ADMIN'})).status,400);assert.equal((await call(a,'/social/me','PATCH',{dailyQuestions:0})).status,400);
    assert.equal((await call(b,'/social/profiles/'+a.id)).status,404);
    const handle='aluno_'+randomUUID().replace(/-/g,'').slice(0,10);await ok(a,'/social/me','PATCH',{handle,avatar:'atlas',visibility:'PUBLIC',dailyQuestions:12,dailyMinutes:25,weeklyMinutes:200});const customized=await ok(a,'/social/me');assert.equal(customized.dailyQuestions,12);assert.equal(customized.avatar,'atlas');
    assert.equal((await call(b,'/social/me','PATCH',{handle})).status,409);
    const search=await ok(b,'/social/users?q='+handle);assert.equal(search.users[0].id,a.id);assert.equal(JSON.stringify(search).includes('example.com'),false);
    const profile=await ok(b,'/social/profiles/'+a.id);assert.equal(profile.xp,null);assert.equal(profile.totalMinutes,null);
  });
  await t.test('study answers are corrected on server, idempotent and award XP only once',async()=>{
    const question=await ok(a,'/questions/'+questions[0]);assert.equal('correctKey'in question,false);
    const key=randomUUID();const body={requestKey:key,selectedKey:'B'};const results=await Promise.all([ok(a,`/questions/${questions[0]}/answer`,'POST',body),ok(a,`/questions/${questions[0]}/answer`,'POST',body)]);
    assert.equal(results[0].correctKey,'B');assert.equal(results[0].xpEarned,3);assert.equal(results[0].id,results[1].id);assert.equal(await db.studyAnswer.count({where:{userId:a.id}}),1);
    const repeat=await ok(a,`/questions/${questions[0]}/answer`,'POST',{requestKey:randomUUID(),selectedKey:'B'});assert.equal(repeat.xpEarned,0);
    assert.equal((await call(a,`/questions/${questions[1]}/answer`,'POST',body)).status,409);
    const stats=await ok(a,'/users/me/stats');assert.equal(stats.answeredCount,2);assert.equal(stats.correctCount,2);assert.equal(stats.xp,3);assert.equal(stats.areas.find(r=>r.area==='MATEMATICA').answered,2);
    for(let i=1;i<5;i++)await ok(a,`/questions/${questions[i]}/answer`,'POST',{requestKey:randomUUID(),selectedKey:'B'});
    const engagement=await ok(a,'/engagement');assert.equal(engagement.streak.todayComplete,true);assert.equal(engagement.rewards.find(r=>r.code==='DAILY_CONSECUTIVE').state,'READY');
  });
  await t.test('difficulty is optional, range checked, unique per user and averages updates',async()=>{
    const endpoint=`/questions/${questions[0]}/difficulty`;assert.equal((await call(b,endpoint,'PUT',{value:5})).status,403);
    assert.equal((await call(a,endpoint,'PUT',{value:11})).status,400);assert.equal((await call(a,endpoint,'PUT',{value:2.5})).status,400);
    let data=await ok(a,endpoint,'PUT',{value:0});assert.equal(data.count,1);assert.equal(data.average,0);
    data=await ok(a,endpoint,'PUT',{value:10});assert.equal(data.count,1);assert.equal(data.average,10);
    await ok(b,`/questions/${questions[0]}/answer`,'POST',{requestKey:randomUUID(),selectedKey:'A'});data=await ok(b,endpoint,'PUT',{value:2});assert.equal(data.average,6);assert.equal(data.count,2);
  });
  await t.test('study correction is unavailable for a question in the user active exam',async()=>{
    const sim=await db.simulado.create({data:{userId:a.id,title:'Prova protegida',durationMin:10,filters:{},items:{create:{questionId:questions[7],order:1,area:'MATEMATICA',snapshot:content,correctKey:'B'}}}});sims.push(sim.id);
    await db.simuladoAttempt.create({data:{simuladoId:sim.id,expiresAt:new Date(Date.now()+600000),xpRuleVersion:2}});
    assert.equal((await call(a,`/questions/${questions[7]}/answer`,'POST',{requestKey:randomUUID(),selectedKey:'B'})).status,409);
    assert.equal((await call(a,`/questions/${questions[7]}/difficulty`,'PUT',{value:5})).status,403);
  });
  await t.test('friend requests require the recipient to accept and privacy is enforced',async()=>{
    await ok(b,'/social/me','PATCH',{visibility:'FRIENDS',shareXp:true,shareTime:true,shareStreak:true});
    assert.equal((await call(a,'/social/profiles/'+b.id)).status,404);
    assert.equal((await call(a,'/social/friends/'+a.id,'POST',{})).status,400);
    await ok(a,'/social/friends/'+b.id,'POST',{});await ok(b,'/social/friends/'+a.id,'POST',{});
    assert.equal((await call(a,'/social/friends/'+b.id,'PATCH',{accept:true})).status,404,'requester cannot accept its own request');
    await ok(b,'/social/friends/'+a.id,'PATCH',{accept:true});const data=await ok(a,'/social/profiles/'+b.id);assert.equal(data.xp,0);assert.equal(data.totalMinutes,0);
    assert.equal((await call(c,'/social/profiles/'+b.id)).status,404);
    const list=await ok(a,'/social/friends?pageSize=1');assert.equal(list.total,1);assert.equal(list.friends[0].status,'ACCEPTED');
    const rank=await ok(a,'/social/ranking');assert.ok(rank.ranking.some(r=>r.id===b.id));
    await ok(b,'/social/me','PATCH',{shareXp:false});assert.equal((await ok(a,'/social/ranking')).ranking.some(r=>r.id===b.id),false);
  });
  await t.test('agoras persist membership, protect administration and revoke invite codes',async()=>{
    const input={name:'Ágora do Saber',description:'Estudo em conjunto',image:'olive',weeklyGoalMinutes:300};await ok(a,'/social/agoras','POST',input);agora=(await ok(a,'/social/agora')).agora;assert.equal(agora.role,'OWNER');
    assert.equal((await call(a,'/social/agoras','POST',input)).status,409);
    await Promise.all([ok(b,'/social/agora/join','POST',{code:agora.inviteCode}),ok(b,'/social/agora/join','POST',{code:agora.inviteCode})]);
    assert.equal((await ok(a,'/social/agora')).total,2);
    const active=await db.studySession.create({data:{userId:b.id,createKey:randomUUID(),controllerId:randomUUID(),targetMs:300000,confirmedMs:15000,status:'RUNNING',lastHeartbeatAt:new Date(),attentionDueAt:new Date(Date.now()+600000)}});
    let room=await ok(a,'/social/agora/room');assert.equal(room.activeCount,1);assert.equal(room.members.find(member=>member.id===b.id).studying,true);assert.equal(room.members.find(member=>member.id===b.id).elapsedMs>=15000,true);assert.equal((await ok(c,'/social/agora/room')).agora,null);
    await db.studySession.update({where:{id:active.id},data:{lastHeartbeatAt:new Date(Date.now()-31000)}});room=await ok(a,'/social/agora/room');assert.equal(room.activeCount,0);assert.equal(room.members.find(member=>member.id===b.id).studying,false);
    assert.equal((await call(b,'/social/agora','PATCH',{weeklyGoalMinutes:500})).status,403);
    assert.equal((await call(c,'/social/agora/members/'+b.id,'DELETE',{})).status,404);
    const group=await ok(b,'/social/agora');assert.equal('inviteCode'in group.agora,false);assert.equal(group.members.find(m=>m.id===a.id).weekXp,null);
    await ok(a,'/social/agora','PATCH',{rotateInvite:true});assert.equal((await call(c,'/social/agora/join','POST',{code:agora.inviteCode})).status,404);
    assert.equal((await call(a,'/social/agora','DELETE',{})).status,409);
    await ok(a,'/social/agora/members/'+b.id,'PATCH',{role:'ADMIN'});await ok(b,'/social/agora','PATCH',{weeklyGoalMinutes:500});assert.equal((await ok(b,'/social/agora')).agora.weeklyGoalMinutes,500);
  });
  await t.test('agora weekly progress only counts activity after joining and hides private details',async()=>{
    const member=await db.agoraMember.findUniqueOrThrow({where:{userId:b.id}}),now=new Date(),day=studyDay(now);
    await db.learningActivity.createMany({data:[{userId:b.id,sourceKey:'test-focus:'+randomUUID(),kind:'FOCUS',sessionId:(await db.studySession.create({data:{userId:b.id,createKey:randomUUID(),controllerId:randomUUID(),targetMs:600000,status:'FINISHED',confirmedMs:600000,finishedAt:now}})).id,occurredAt:new Date(member.joinedAt.getTime()+1),day,durationMs:600000}]});
    const data=await ok(a,'/social/agora');assert.equal(data.agora.totalMinutes,10);assert.equal(data.members.find(m=>m.id===b.id).todayMinutes,10);
    await ok(b,'/social/me','PATCH',{shareTime:false});assert.equal((await ok(a,'/social/agora')).members.find(m=>m.id===b.id).todayMinutes,null);
    const reward=(await ok(a,'/engagement')).rewards.find(r=>r.code==='JOIN_AGORA');assert.equal(reward.state,'READY');
    const claims=await Promise.all([ok(a,`/engagement/rewards/${reward.id}/claim`,'POST',{}),ok(a,`/engagement/rewards/${reward.id}/claim`,'POST',{})]);assert.equal(claims.reduce((n,r)=>n+r.xpEarned,0),10);
    await ok(a,'/social/agora/members/'+b.id,'PATCH',{role:'OWNER'});await ok(a,'/social/agora/members/'+a.id,'DELETE',{});assert.equal((await ok(a,'/social/agora')).agora,null);
    await ok(a,'/social/agora/join','POST',{code:(await ok(b,'/social/agora')).agora.inviteCode});assert.equal((await ok(a,'/engagement')).rewards.find(r=>r.code==='JOIN_AGORA').state,'CLAIMED');
  });
  await t.test('daily question is global, stable and reveals correction only to the student who answered',async()=>{
    const day=studyDay(new Date());await db.dailyQuestion.upsert({where:{day},create:{day,questionId:questions[11]},update:{questionId:questions[11]}});
    const first=await ok(a,'/daily-question'),same=await ok(b,'/daily-question');assert.equal(first.question.id,questions[11]);assert.equal(same.question.id,first.question.id);assert.equal(first.answer,null);assert.equal('correctKey'in first.question,false);
    await ok(a,`/questions/${first.question.id}/answer`,'POST',{requestKey:randomUUID(),selectedKey:'B'});
    const answered=await ok(a,'/daily-question'),privateView=await ok(b,'/daily-question');assert.equal(answered.answer.correctKey,'B');assert.equal(answered.answer.isCorrect,true);assert.equal(privateView.answer,null);assert.equal(JSON.stringify(privateView).includes('correctKey'),false);
  });
  await t.test('referrals require a new account, actual activity on two days and one reward',async()=>{
    assert.equal((await call(a,'/social/referrals','POST',{code:meA.referralCode})).status,400);
    await ok(c,'/social/referrals','POST',{code:meA.referralCode});assert.equal((await call(c,'/social/referrals','POST',{code:meB.referralCode})).status,409);
    assert.equal((await ok(a,'/engagement')).rewards.find(r=>r.code==='VALID_INVITE').state,'IN_PROGRESS');
    const now=new Date(),day=studyDay(now),yesterday=addDays(day,-1);await db.user.update({where:{id:c.id},data:{createdAt:new Date(Date.now()-2*86400000)}});await db.referral.update({where:{inviteeId:c.id},data:{createdAt:new Date(Date.now()-2*86400000)}});
    for(let i=0;i<10;i++){const answer=await db.studyAnswer.create({data:{userId:c.id,questionId:questions[i],requestKey:randomUUID(),selectedKey:'B',isCorrect:true}});await db.learningActivity.create({data:{userId:c.id,sourceKey:'referral-test:'+answer.id,kind:'QUESTION',questionId:questions[i],studyAnswerId:answer.id,isCorrect:true,occurredAt:i<5?new Date(Date.now()-86400000):now,day:i<5?yesterday:day,area:'MATEMATICA'}});}
    await ok(a,'/social/me');const reward=(await ok(a,'/engagement')).rewards.find(r=>r.code==='VALID_INVITE');assert.equal(reward.state,'READY');await ok(a,`/engagement/rewards/${reward.id}/claim`,'POST',{});await ok(a,'/social/me');assert.equal((await ok(a,`/engagement/rewards/${reward.id}/claim`,'POST',{})).xpEarned,0);
  });
  await t.test('global ranking honors opt-in sharing and friend removal hides friend-only profiles',async()=>{
    await ok(a,'/social/me','PATCH',{shareXp:false});assert.equal((await ok(null,'/ranking')).ranking.some(r=>r.name==='Estudante 0'),false);
    await ok(a,'/social/me','PATCH',{shareXp:true});const rank=await ok(null,'/ranking?pageSize=50');assert.ok(rank.ranking.some(r=>r.name==='Estudante 0'));assert.equal(JSON.stringify(rank).includes('example.com'),false);
    await ok(a,'/social/friends/'+b.id,'DELETE',{});assert.equal((await call(a,'/social/profiles/'+b.id)).status,404);
  });
  await t.test('review lists only the owner latest mistakes and progress counts each question once',async()=>{
    const current=await ok(b,'/users/me/review-questions?pageSize=10');assert.ok(current.questions.some(q=>q.id===questions[0]));assert.equal(JSON.stringify(current).includes('correctKey'),false);
    const privateView=await ok(c,'/users/me/review-questions');assert.equal(privateView.total,0);
    const mistaken=await db.learningActivity.findFirstOrThrow({where:{userId:b.id,questionId:questions[0],isCorrect:false}});
    await db.learningActivity.update({where:{id:mistaken.id},data:{occurredAt:new Date(Date.now()-2*86400000),day:studyDay(new Date(Date.now()-2*86400000))}});
    const answer=await ok(b,`/questions/${questions[0]}/answer`,'POST',{requestKey:randomUUID(),selectedKey:'B'});assert.equal(answer.xpEarned,4,'first correct and a single eligible delayed review');
    assert.equal((await ok(b,'/users/me/review-questions')).total,0);
    const progress=await ok(b,'/users/me/learning-progress');assert.equal(progress.subjects.find(s=>s.id==='matematica').answered,1);assert.equal(progress.subjects.find(s=>s.id==='matematica').correct,1);
    assert.equal((await ok(b,`/questions/${questions[0]}/answer`,'POST',{requestKey:randomUUID(),selectedKey:'B'})).xpEarned,0);
    const continuing=await ok(a,'/users/me/continue-study');assert.ok(continuing.attempt);assert.equal(continuing.attempt.title,'Prova protegida');assert.equal((await ok(b,'/users/me/continue-study')).attempt,null);
  });
});
