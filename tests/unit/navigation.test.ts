import { test, expect } from 'vitest';
import { match, parseRoute, instruction } from '../../src/navigation/route';

const r = parseRoute('Park', [
  {maneuver:{type:'depart'},name:'A',duration:30,geometry:{coordinates:[[0,0],[0,.002]]}},
  {maneuver:{type:'turn',modifier:'right'},name:'B',duration:50,geometry:{coordinates:[[0,.002],[.003,.002]]}},
  {maneuver:{type:'arrive'},name:'',duration:0,geometry:{coordinates:[[.003,.002]]}},
]);
test('route progress follows road distance and remaining time',()=>{
  const a=match(r,[0,.001])!;
  expect(a.instruction).toBe('Turn right onto B');
  expect(a.seconds).toBeCloseTo(65);
  expect(match(r,[.0015,.002])!.seconds).toBeCloseTo(25);
  expect(match(r,[.003,.002])!.left).toBeCloseTo(0);
});
test('no directions off route or past a large jump',()=>{
  expect(match(r,[.005,.005])).toBeNull();
  expect(match(r,[.003,.002],0,100)).toBeNull();
  expect(()=>parseRoute('Empty',[])).toThrow();
});
test('roundabouts and ramps',()=>{
  expect(instruction({type:'roundabout',exit:2},'Main')).toContain('exit 2');
  expect(instruction({type:'off ramp',modifier:'slight right'},'')).toBe('Take the exit right');
});
