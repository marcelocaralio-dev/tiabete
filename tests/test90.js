// test90: verificações estáticas das correções de alarmes (duplicados, não disparam, salvamento)
const fs=require('fs');let f=0;const ok=(c,m)=>{console.log((c?'ok: ':'FALHA: ')+m);if(!c)f++;};
const n=fs.readFileSync('native/native.js','utf8'),i=fs.readFileSync('native/insrem-native.js','utf8'),p=fs.readFileSync('scripts/patch-android.js','utf8'),e=fs.readFileSync('src/extras.js','utf8');
const ca=fs.readFileSync('src/central-alertas.js','utf8');ok(ca.indexOf("msPut('rem-active'")>-1&&/remSchedule\(m\.value\.items/.test(n),'rem-active gravado pela Central e lido ao agendar');
ok(!/[^.\w]ln\.schedule\(/.test(n.replace(/function lnSchedule[\s\S]*?\n}/,'')),'agendamentos passam por lnSchedule');
ok(/isExactNotification\s*:\s*false/.test(n),'alarme exato negado => não exato');
ok(/tbLiveAlarms/.test(n)&&/tbLiveAlarms/.test(i),'reconcile confere alarmes vivos');
ok(/alarmsExist/.test(p),'plugin nativo alarmsExist');
ok(/TbTimeReceiver/.test(p)&&/TIMEZONE_CHANGED/.test(p),'receiver de hora/fuso');
ok(/setExactAndAllowWhileIdle/.test(p),'repetições com allow-while-idle');
ok(/arDailyOwner/.test(n)&&/arPlanYields/.test(n)&&/arPostCovered/.test(n)&&/remTimesLoad/.test(n),'de-duplicação REM/plano/pós (regras centrais)');
ok(/PLS_MIN/.test(n)&&/tbPlanAck/.test(n),'adiar/feito do plano mexem na bandeja');
ok(/msSave/.test(e),'salvamento confiável');
console.log(f?f+' falha(s)':'test90 ok');process.exit(f?1:0);
