package org.eattrio.preflight;
import java.time.*;
import java.util.*;
public final class EnergyPolicyTest {
  static int n=0;
  static void check(boolean b,String name){if(!b)throw new AssertionError(name);n++;System.out.println("PASS "+name);}
  static Instant i(String s){return Instant.parse(s);}
  static EnergyPolicy.Interval span(String a,String b,String origin){return new EnergyPolicy.Interval(i(a),i(b),origin);}
  static EnergyPolicy.Window day(String date,String zone,String now){return EnergyPolicy.window(LocalDate.parse(date),ZoneId.of(zone),i(now));}
  public static void main(String[] args){
    var bangkok=day("2026-12-26","Asia/Bangkok","2026-12-26T07:00:00Z");
    check(bangkok.start.equals(i("2026-12-25T17:00:00Z"))&&bangkok.end.equals(i("2026-12-26T07:00:00Z"))&&!bangkok.wholeDay,"selected current civil day capped at actual now");
    var historical=day("2026-12-25","Asia/Bangkok","2026-12-26T07:00:00Z");
    check(historical.wholeDay&&Duration.between(historical.start,historical.end).toHours()==24,"historical civil day spans next midnight");
    var spring=day("2026-03-08","America/New_York","2026-03-10T12:00:00Z");
    var fall=day("2026-11-01","America/New_York","2026-11-03T12:00:00Z");
    check(Duration.between(spring.start,spring.end).toHours()==23,"spring DST 23h");
    check(Duration.between(fall.start,fall.end).toHours()==25,"fall DST 25h");
    var leap=day("2024-02-29","Asia/Bangkok","2024-03-02T00:00:00Z");
    check(leap.end.equals(i("2024-02-29T17:00:00Z")),"leap day boundary");
    try{day("2026-12-27","Asia/Bangkok","2026-12-26T07:00:00Z");throw new AssertionError();}catch(IllegalArgumentException good){check(true,"future date rejected");}
    try{day("2011-12-30","Pacific/Apia","2012-01-02T00:00:00Z");throw new AssertionError();}catch(IllegalArgumentException good){check(true,"skipped civil date refused");}
    var single=Set.of("source.a");
    var merged=EnergyPolicy.prove(historical,single,List.of(span("2026-12-24T16:00:00Z","2026-12-25T00:00:00Z","source.a"),span("2026-12-24T22:00:00Z","2026-12-25T18:00:00Z","source.a")),true);
    check(merged.verified&&merged.through.equals(historical.end),"single origin overlapping intervals clipped and merged");
    var gap=EnergyPolicy.prove(historical,single,List.of(span("2026-12-24T17:00:00Z","2026-12-25T00:00:00Z","source.a"),span("2026-12-25T01:00:00Z","2026-12-25T17:00:00Z","source.a")),true);
    check(!gap.verified&&gap.through.equals(i("2026-12-25T00:00:00Z")),"gap never inferred covered");
    check(!EnergyPolicy.prove(historical,Set.of("source.a","source.b"),List.of(span("2026-12-24T17:00:00Z","2026-12-25T17:00:00Z","source.a")),true).verified,"multiple contributing origins not coverage proof");
    check(!EnergyPolicy.prove(historical,single,List.of(span("2026-12-24T17:00:00Z","2026-12-25T17:00:00Z","source.b")),true).verified,"wrong origin ignored");
    check(!EnergyPolicy.prove(historical,single,List.of(span("2026-12-24T17:00:00Z","2026-12-25T17:00:00Z","source.a")),false).verified,"pagination/record completeness missing fails closed");
    check(!EnergyPolicy.prove(historical,single,List.of(),true).verified,"empty raw evidence not zero/full day");
    var current=EnergyPolicy.prove(bangkok,single,List.of(span("2026-12-25T17:00:00Z","2026-12-26T06:59:00Z","source.a")),true);
    check(!current.verified&&current.through.equals(i("2026-12-26T06:59:00Z")),"lagging today snapshot remains partial");
    System.out.println("TOTAL "+n+" policy checks");
  }
}
