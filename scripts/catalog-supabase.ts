import { learningPaths, courses, lessons } from '../src/data';
import { quizzes, questions } from '../src/quiz_data';
import { buildSeedItemPayloads, validateSeedData } from './seedValidator';
import { ACTIVE_BADGE_DEFINITIONS, toActiveBadgeDocument } from '../server/services/badgeDefinitions';
import { SERVER_SIMULATIONS } from '../server/simulationDefinitions';
import { writeFileSync } from 'node:fs';

validateSeedData(learningPaths,courses,lessons,quizzes,questions);
const items=[
  ...buildSeedItemPayloads(learningPaths,courses,lessons,quizzes,questions),
  ...ACTIVE_BADGE_DEFINITIONS.map(d=>({collection:'badges',id:d.badgeId,data:toActiveBadgeDocument(d)})),
  ...SERVER_SIMULATIONS.map(({answers,...d})=>({collection:'simulations',id:d.simulationId,data:{...d,scenarioCount:Object.keys(answers).length}}))
];
const now=new Date().toISOString();
const writes=items.map(({collection,id,data})=>({collection,id,type:'create',body:{...data,createdAt:now,updatedAt:now}}));
console.log(writes.length, "catalog items");
if(process.argv[2]) writeFileSync(process.argv[2],JSON.stringify(writes));
