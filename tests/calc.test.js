const test=require('node:test'), eq=require('node:assert').strictEqual, same=require('node:assert').deepStrictEqual;
const c=require('../calc.js');
const shift=(x={})=>({id:'s',siteId:'a',name:'Clean',type:'recurring',days:[1,2,3,4,5],date:'',startTime:'06:00',endTime:'09:00',chargeRate:50,chargeRateType:'hourly',payRate:30,payRateType:'hourly',...x});
const site={id:'a',name:'Site',workPublicHolidays:true}, closed={...site,workPublicHolidays:false};
const emp=(x={})=>({id:'e',payRate:30,payRateType:'hourly',superEligible:true,...x});
const job=(date,x={})=>({id:date,shiftId:'s',siteId:'a',date,assignedTo:'e',status:'completed',clockIn:'',clockOut:'',breakStart:'',breakEnd:'',...x});
const pay=(e,month,jobs,s=shift())=>c.payFor(e,month,jobs,()=>s,()=>site);
const AUG=[2026,7]; // 21 weekdays

test('every charge rate type',()=>{
  const rev=(type,rate)=>c.planShift(shift({chargeRateType:type,chargeRate:rate}),site,null,...AUG).revenue;
  eq(rev('hourly',50),21*3*50); eq(rev('daily',200),4200); eq(rev('fixed',200),4200); eq(rev('weekly',500),2100); eq(rev('monthly',5000),5000);
});
test('cost includes super, unless not eligible',()=>{
  eq(c.planShift(shift(),site,null,...AUG).cost,2116.8); eq(c.planShift(shift(),site,emp({superEligible:false}),...AUG).cost,1890);
});
test('a one-off counts once, in its own month',()=>{
  const s=shift({type:'oneoff',days:[],date:'2026-08-19',chargeRate:100,staffCount:2});
  eq(c.planShift(s,site,null,2026,7).revenue,300); eq(c.planShift(s,site,null,2026,7).wages,180); eq(c.planShift(s,site,null,2026,8).revenue,0);
});
test('public holidays and leave are not charged',()=>{
  const dec=s=>c.visitsInMonth(shift(),s,2026,11).length;
  eq(dec(site),23); eq(dec(closed),21); // Christmas Day and the Boxing Day holiday
  eq(c.visitsInMonth(shift(),site,2026,7,(id,d)=>d==='2026-08-03'?{leaveType:'rdo',status:'scheduled'}:null).length,20);
});
test('pay by the hour is exact to the minute',()=>{
  eq(c.timeDiffHrs('06:00','09:15'),3.25); eq(c.timeDiffHrs('22:00','02:00'),4);
  const p=pay(emp(),'2026-08',[job('2026-08-03',{clockIn:'06:00',clockOut:'09:30',breakStart:'07:00',breakEnd:'07:15'})]);
  eq(p.hours,3.25); eq(p.gross,97.5); eq(p.superAmt,11.7); eq(p.total,109.2);
});
test('pay per job ignores hours',()=>eq(pay(emp({payRate:150,payRateType:'job'}),'2026-08',[job('2026-08-03')]).gross,150));
test('work outside the pay period is reported, never lost',()=>{
  const jobs=['24','25','26','28','31'].map(d=>job('2026-08-'+d)), p=pay(emp(),'2026-08',jobs);
  eq(p.hours+p.outside.hours,15); eq(p.jobs+p.outside.jobs,5);
});
test('only completed jobs by that person are paid',()=>eq(pay(emp(),'2026-08',[job('2026-08-03',{assignedTo:'x'}),job('2026-08-04',{status:'scheduled'})]).total,0));
test('unusual or missing clock times are flagged',()=>{
  const f=x=>c.jobHours(job('2026-08-03',x),shift()).flag;
  eq(f({clockIn:'06:05',clockOut:'09:00'}),''); eq(/Clocked 23h/.test(f({clockIn:'00:00',clockOut:'23:00'})),true); eq(/No clock times/.test(f({})),true);
});
test('estimate on the shift form',()=>{
  eq(c.estimateShift({type:'oneoff',hours:3,days:5,staff:1,chargeType:'hourly',charge:100,payType:'hourly',pay:0}).revenue,300);
  eq(c.estimateShift({type:'recurring',hours:3,days:5,chargeType:'hourly',charge:100,payType:'hourly',pay:0}).revenue,1500);
});
test('Victorian holidays',()=>{
  const h=c.holidaysIn(2027);
  ['2027-01-01','2027-01-26','2027-03-08','2027-03-26','2027-03-27','2027-03-28','2027-03-29','2027-04-25','2027-06-14','2027-11-02','2027-12-25','2027-12-26','2027-12-27','2027-12-28'].forEach(d=>eq(!!h[d],true,d));
  eq(!!c.holidaysIn(2026)['2026-12-28'],true); eq(!!c.holidaysIn(2026)['2026-04-06'],true); eq(c.holidaysIn(2028)['2028-04-14'],'Good Friday');
});
test('status: missed, night shift, holiday, sick',()=>{
  const d=c.parseDate('2026-08-19'), at=t=>new Date('2026-08-19T'+t), night=shift({startTime:'22:00',endTime:'02:00'});
  eq(c.statusOf(null,shift(),site,null,d,at('12:00:00')),'overdue'); eq(c.statusOf(null,shift(),site,null,d,at('08:00:00')),'scheduled');
  eq(c.statusOf(null,night,site,null,d,at('23:30:00')),'scheduled'); eq(c.statusOf(null,night,site,null,d,new Date('2026-08-20T03:00:00')),'overdue');
  eq(c.statusOf(null,shift(),closed,null,c.parseDate('2026-12-25'),new Date('2026-12-26T12:00:00')),'public_holiday');
  eq(c.statusOf(null,shift(),site,{status:'sick'},d,at('05:00:00')),'sick');
  eq(c.statusOf(null,shift({createdAt:'2026-09-01T00:00:00Z'}),site,null,d,new Date('2026-09-02T00:00:00')),'scheduled');
});
test('Melbourne date on any device',()=>same(c.toDateStr(c.melbourneNow(new Date('2026-12-30T14:00:00Z'))),'2026-12-31'));
