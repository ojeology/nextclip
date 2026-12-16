/* Cross-case milestones. Original case saves remain independently owned. */
(function(root){'use strict';
 var ONE='bryme-detective-case-001',TWO='bryme-detective-case-002-v1',THREE='bryme-detective-case-003-v1';
 var ONE_DONE='bryme-detective-case-001-completed-v1',TWO_DONE='bryme-detective-case-002-completed-v1',THREE_DONE='bryme-detective-case-003-completed-v1';
 function get(key){try{return root.localStorage.getItem(key);}catch(e){return null;}}
 function put(key){try{root.localStorage.setItem(key,'1');return true;}catch(e){return false;}}
 function parse(key){try{var s=get(key);return s?JSON.parse(s):null;}catch(e){return null;}}
 function first(){return parse(ONE);} function second(){return parse(TWO);} function third(){return parse(THREE);}
 function firstComplete(){var s=first(),saga=parse('bryme-blackwood-saga-v1');var yes=get(ONE_DONE)==='1'||!!(s&&s.accusation&&s.accusation.correct===true)||!!(saga&&saga.version===1&&saga.completed&&saga.completed['5']===true);if(yes)put(ONE_DONE);return yes;}
 function legacySecond(){var s=second();return !!(s&&s.version===1&&typeof s.phase==='string'&&s.phase!=='intro');}
 function secondComplete(){var s=second();var yes=get(TWO_DONE)==='1'||!!(s&&s.phase==='ending');if(yes)put(TWO_DONE);return yes;}
 function thirdComplete(){var s=third();var yes=get(THREE_DONE)==='1'||!!(s&&s.phase==='ending');if(yes)put(THREE_DONE);return yes;}
 function canEnterSecond(){return firstComplete()||legacySecond()||secondComplete();}
 function canEnterThird(){var s=third();return secondComplete()||thirdComplete()||!!(s&&s.version===1&&typeof s.phase==='string'&&s.phase!=='intro');}
 function restart(key){try{if(key===ONE&&firstComplete()&&get(ONE_DONE)!=='1')return false;if(key===TWO&&secondComplete()&&get(TWO_DONE)!=='1')return false;if(key===THREE&&thirdComplete()&&get(THREE_DONE)!=='1')return false;root.localStorage.removeItem(key);return true;}catch(e){return false;}}
 root.BRYMEProgress={first:first,second:second,third:third,firstComplete:firstComplete,secondComplete:secondComplete,thirdComplete:thirdComplete,canEnterSecond:canEnterSecond,canEnterThird:canEnterThird,markFirst:function(){return put(ONE_DONE)},markSecond:function(){return put(TWO_DONE)},markThird:function(){return put(THREE_DONE)},restartFirst:function(){return restart(ONE)},restartSecond:function(){return restart(TWO)},restartThird:function(){return restart(THREE)}};
})(typeof globalThis!=='undefined'?globalThis:this);
