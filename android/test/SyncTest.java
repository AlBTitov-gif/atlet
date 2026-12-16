package app.atlet.sync;

import java.time.LocalDate;
import org.json.*;

public final class SyncTest {
    static final String key = "test-key-not-real";
    static final String token = "synthetic123";
    static final String address = Garmin.RECEIVER+"?token="+token;
    static final LocalDate today = LocalDate.of(2026,1,2);
    static final long now = 1767348000000L;
    static void expect(boolean v) { if (!v) throw new AssertionError(); }
    interface Action { void run() throws Exception; }
    static void reject(Action a) throws Exception {
        try { a.run(); throw new AssertionError("invalid input accepted"); }
        catch (Garmin.Problem | JSONException | java.time.DateTimeException expected) {}
    }
    static final class Fake implements Garmin.Transport {
        int tokens,reads,writes;
        boolean expire, wrongAck;
        String rows = "[{calendarDate:'2025-12-27',totalSteps:0},{calendarDate:'2026-01-02',totalSteps:12400,heartRate:75},{calendarDate:'2026-01-01',totalSteps:null}]";
        String packet;
        public String call(String url,String auth,String body) throws Exception {
            if (url.startsWith(Garmin.RECEIVER+"?")) {
                expect(auth==null && url.equals(address+"&import=history"));
                expect(!body.contains(key) && !body.contains("heartRate") && !body.contains("jwt"));
                writes++;
                packet=body;
                return wrongAck ? "{ok:true,days:1}" : "{ok:true,days:2}";
            }
            expect(url.startsWith("https://personal.connectapi.garmin.com/"));
            if (url.endsWith("/token")) {
                expect(("ApiKey "+key).equals(auth) && body.isEmpty());
                return "sample.jwt."+(++tokens)+"\n";
            }
            expect(url.endsWith("/dailysummaries?startDate=2025-12-27&endDate=2026-01-02"));
            expect(auth.equals("Bearer sample.jwt."+tokens) && body==null);
            reads++;
            if (expire) { expire=false; throw new Garmin.Status(401,true); }
            return "{data:"+rows+"}";
        }
    }
    public static void main(String[] args) throws Exception {
        JSONObject c=Garmin.setup(address+"&date=ДАТА&steps=ШАГИ",key);
        expect(Garmin.setup(address,key).getString("receiver").equals(token));
        reject(()->Garmin.setup(key,key));
        reject(()->Garmin.setup(address,address));
        reject(()->Garmin.setup(address.replace("https:","http:"),key));
        reject(()->Garmin.setup(address.replace("workers.dev","invalid"),key));
        Fake f=new Fake();
        Garmin g=new Garmin(f);
        JSONObject d=g.totals(c,today,now);
        expect(d.length()==2 && d.getLong("2025-12-27")==0 && d.getLong("2026-01-02")==12400);
        g.publish(c,d);
        g.totals(new JSONObject(c.toString()),today,now+1800000);
        expect(f.tokens==1);
        f.expire=true;
        g.totals(c,today,now+3600000);
        expect(f.tokens==2 && f.reads==4);
        g.totals(c,today,now+86400000);
        expect(f.tokens==3);
        f.rows="[]";
        g.publish(c,g.totals(c,today,now+86400001));
        expect(f.writes==1);
        for(String invalid:new String[]{"[{calendarDate:'2026-01-02',totalSteps:-1}]",
            "[{calendarDate:'2026-01-02',totalSteps:3.4}]",
            "[{calendarDate:'2026-01-03',totalSteps:5}]",
            "[{calendarDate:'2026-01-01',totalSteps:8},{calendarDate:'2026-01-01',totalSteps:9}]"}) {
            f.rows=invalid;
            reject(()->g.totals(c,today,now+86400001));
        }
        f.wrongAck=true;
        reject(()->g.publish(c,d));
        System.out.println(f.packet);
    }
}
