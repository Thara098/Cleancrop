/* CleanCops: dates, hours, pay and invoice calculations.
   Nothing here touches the page or the database, so it can be tested on its own: npm test */

const GST   = 0.10;
const SUPER = 0.12; // Australian super guarantee rate from 1 Jul 2025
// Days of the month that payroll covers. Work outside them is reported on the Payroll page, not paid.
// To be confirmed by the business.
const PAY_PERIOD = {from:1, to:25};
const HOURS_TOLERANCE = 0.25; // clocked hours further than this from the schedule are flagged

const pad = n => String(n).padStart(2,'0');
function toDateStr(d){ return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate()); }
function parseDate(s){ const[y,m,d]=s.split('-').map(Number); return new Date(y,m-1,d); }
function addDays(d,n){ const t=new Date(d); t.setDate(t.getDate()+n); return t; }

// The time on a Melbourne wall clock, whatever the device is set to.
function melbourneNow(at=new Date()){
  return new Date(at.toLocaleString('en-US',{timeZone:'Australia/Melbourne'}));
}

// ── Victorian public holidays ──
// The Friday before the AFL Grand Final is announced each year, so it has to be added by hand.
const AFL_FRIDAY = {2026:'2026-09-25', 2027:'2027-09-24'};
function easterSunday(y){
  const a=y%19, b=Math.floor(y/100), c=y%100, d=Math.floor(b/4), e=b%4, f=Math.floor((b+8)/25), g=Math.floor((b-f+1)/3);
  const h=(19*a+b-d-g+15)%30, i=Math.floor(c/4), k=c%4, l=(32+2*e+2*i-h-k)%7, m=Math.floor((a+11*h+22*l)/451);
  return new Date(y, Math.floor((h+l-7*m+114)/31)-1, (h+l-7*m+114)%31+1);
}
const holidayCache = {};
function holidaysIn(y){
  if(holidayCache[y]) return holidayCache[y];
  const out={}, add=(d,name)=>{ out[toDateStr(d)]=name; };
  const nth=(month,dow,n)=>{ const f=new Date(y,month,1); return new Date(y,month,1+(dow-f.getDay()+7)%7+(n-1)*7); };
  const weekend=d=>d.getDay()===0||d.getDay()===6;
  const nextMonday=d=>addDays(d,(8-d.getDay())%7||7);
  const ny=new Date(y,0,1), aus=new Date(y,0,26), xmas=new Date(y,11,25), box=new Date(y,11,26), easter=easterSunday(y);
  add(ny,"New Year's Day"); if(weekend(ny)) add(nextMonday(ny),"New Year's Day holiday");
  add(weekend(aus)?nextMonday(aus):aus,'Australia Day');
  add(nth(2,1,2),'Labour Day (VIC)');
  add(addDays(easter,-2),'Good Friday'); add(addDays(easter,-1),'Easter Saturday'); add(easter,'Easter Sunday'); add(addDays(easter,1),'Easter Monday');
  add(new Date(y,3,25),'Anzac Day');
  add(nth(5,1,2),"King's Birthday (VIC)");
  if(AFL_FRIDAY[y]) out[AFL_FRIDAY[y]]='Friday before the AFL Grand Final (VIC)';
  add(nth(10,2,1),'Melbourne Cup Day (VIC)');
  add(xmas,'Christmas Day'); if(weekend(xmas)) add(new Date(y,11,27),'Christmas Day holiday');
  add(box,'Boxing Day'); if(weekend(box)) add(new Date(y,11,28),'Boxing Day holiday');
  return holidayCache[y]=out;
}
function publicHolidayName(d){ return holidaysIn(d.getFullYear())[toDateStr(d)] || null; }

// ── Hours and money ──
function toMins(t){ const[h,m]=(t||'0:00').split(':').map(Number); return h*60+m; }
function timeDiffHrs(t1,t2){
  let mins=toMins(t2)-toMins(t1);
  if(mins<0) mins+=24*60; // past midnight
  return mins/60;
}
const fmtHrs = h => String(Math.round(h*100)/100);
const cents  = n => Math.round((n+Number.EPSILON)*100)/100;
const money  = n => (n<0?'-$':'$')+Math.abs(cents(n)).toLocaleString('en-AU',{minimumFractionDigits:2, maximumFractionDigits:2});
const money0 = n => (n<0?'-$':'$')+Math.abs(Math.round(n)).toLocaleString('en-AU'); // headline figures

function jobHours(job, shift){
  const scheduled=timeDiffHrs(shift.startTime, shift.endTime);
  if(!job.clockIn || !job.clockOut) return {scheduled, actual:null, paid:scheduled, flag:'No clock times. Scheduled hours used.'};
  const rest=job.breakStart&&job.breakEnd ? timeDiffHrs(job.breakStart,job.breakEnd) : 0;
  const actual=Math.max(0, timeDiffHrs(job.clockIn,job.clockOut)-rest);
  const flag=Math.abs(actual-scheduled)>HOURS_TOLERANCE ? `Clocked ${fmtHrs(actual)}h, scheduled ${fmtHrs(scheduled)}h.` : '';
  return {scheduled, actual, paid:actual, flag};
}

// ── Planned work ──
function worksOn(shift, date){
  return shift.type==='oneoff' ? shift.date===toDateStr(date) : (shift.days||[]).includes(date.getDay());
}
// The day is off if someone marked leave, or it is a public holiday and the site does not work on them.
function dayOff(shift, site, date, job){
  if(job?.leaveType) return job.leaveType;
  if(job && job.status!=='scheduled') return '';
  return shift.type!=='oneoff' && site && !site.workPublicHolidays && publicHolidayName(date) ? 'public_holiday' : '';
}
function visitsInMonth(shift, site, y, mo, jobOn=()=>null){
  const out=[];
  for(let d=new Date(y,mo,1); d.getMonth()===mo; d=addDays(d,1)){
    if(worksOn(shift,d) && !dayOff(shift,site,d,jobOn(shift.id,toDateStr(d)))) out.push(toDateStr(d));
  }
  return out;
}
// One place for every rate type. "Fixed" is a flat amount for each visit.
function rateTotal(type, rate, hoursPerVisit, visits, visitsPerWeek=1){
  if(!visits) return 0;
  switch(type){
    case 'daily':
    case 'fixed':
    case 'job':     return visits*rate;
    case 'weekly':  return visits/(visitsPerWeek||1)*rate;
    case 'monthly': return rate;
    default:        return visits*hoursPerVisit*rate; // hourly
  }
}
// Revenue and cost of one shift in one month, from the schedule. Cost includes super.
function planShift(shift, site, worker, y, mo, jobOn){
  const visits=visitsInMonth(shift,site,y,mo,jobOn).length, hours=timeDiffHrs(shift.startTime,shift.endTime);
  const perWeek=shift.days?.length||1, staff=shift.type==='oneoff' ? Number(shift.staffCount)||1 : 1;
  const revenue=cents(rateTotal(shift.chargeRateType,shift.chargeRate||0,hours,visits,perWeek));
  const wages=rateTotal(shift.payRateType,shift.payRate||0,hours,visits,perWeek)*staff;
  const superAmt=worker?.superEligible===false ? 0 : wages*SUPER;
  return {visits, hours:hours*visits, revenue, wages:cents(wages), superAmt:cents(superAmt), cost:cents(wages+superAmt)};
}
// The estimate on the shift form: a week of a recurring shift, or the whole of a one-off job.
function estimateShift({type, hours, days, staff, chargeType, charge, payType, pay}){
  const once=type==='oneoff', visits=once?1:days, people=once?(staff||1):1;
  const amount=(t,rate)=> !once && t==='monthly' ? rate*12/52 : rateTotal(t,rate,hours,visits,visits);
  const revenue=cents(amount(chargeType,charge)), wages=cents(amount(payType,pay)*people), superAmt=cents(wages*SUPER);
  return {hours:hours*visits*people, revenue, wages, superAmt, profit:cents(revenue-wages-superAmt)};
}

// ── Payroll ──
function inPayPeriod(dateStr){ const d=Number(dateStr.slice(8)); return d>=PAY_PERIOD.from && d<=PAY_PERIOD.to; }
// Pay for one person in one month, from completed jobs. The result is plain data, so it can be stored when approved.
function payFor(employee, monthStr, jobs, getShift, getSite){
  const done=jobs.filter(j=>j.assignedTo===employee.id && j.status==='completed' && j.date.startsWith(monthStr))
    .sort((a,b)=>a.date.localeCompare(b.date));
  const rate=employee.payRate||0, perJob=employee.payRateType==='job';
  const lines={}, flags=[], outside={jobs:0,hours:0};
  let missing=0;
  done.forEach(j=>{
    const sh=getShift(j.shiftId), site=getSite(j.siteId);
    if(!sh||!site){ missing++; return; }
    const h=jobHours(j,sh);
    if(!inPayPeriod(j.date)){ outside.jobs++; outside.hours+=h.paid; return; }
    if(h.flag) flags.push({jobId:j.id, date:j.date, shift:sh.name, note:h.flag});
    const l=lines[sh.id]||(lines[sh.id]={site:site.name, address:site.address||'', shift:sh.name, start:sh.startTime, end:sh.endTime, jobs:0, scheduled:0, hours:0, clocked:false});
    l.jobs++; l.scheduled+=h.scheduled; l.hours+=h.paid; if(h.actual!==null) l.clocked=true;
  });
  const rows=Object.values(lines);
  rows.forEach(l=>{ l.amount=cents(perJob ? l.jobs*rate : l.hours*rate); });
  const sum=k=>rows.reduce((t,l)=>t+l[k],0);
  const gross=cents(perJob ? sum('jobs')*rate : sum('hours')*rate);
  const superAmt=employee.superEligible===false ? 0 : cents(gross*SUPER);
  return {rows, flags, outside, missing, jobs:sum('jobs'), scheduled:sum('scheduled'), hours:sum('hours'),
    rate, rateType:employee.payRateType||'hourly', superEligible:employee.superEligible!==false, gross, superAmt, total:cents(gross+superAmt)};
}

// ── Status shown for a shift on a day ──
function statusOf(job, shift, site, worker, date, now){
  const off=dayOff(shift,site,date,job);
  if(off) return off;
  if(job?.status==='completed' || job?.status==='in_progress') return job.status;
  const due=new Date(date), [eh,em]=shift.endTime.split(':').map(Number);
  due.setHours(eh,em,0,0);
  if(shift.endTime<=shift.startTime) due.setDate(due.getDate()+1); // finishes the next morning
  // days before the shift was set up were never due
  const existed=job || !shift.createdAt || toDateStr(date)>=toDateStr(melbourneNow(new Date(shift.createdAt)));
  if(due<now) return existed ? 'overdue' : 'scheduled';
  return worker?.status==='sick' ? 'sick' : 'scheduled';
}

if(typeof module!=='undefined') module.exports={PAY_PERIOD, toDateStr, parseDate, addDays, melbourneNow, holidaysIn, publicHolidayName,
  timeDiffHrs, money, jobHours, visitsInMonth, rateTotal, planShift, estimateShift, inPayPeriod, payFor, statusOf};
