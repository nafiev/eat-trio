package org.eattrio.preflight;

import java.time.*;
import java.util.*;

/** Pure calendar/coverage policy. No Android APIs, no device data, no energy synthesis.
 * Health Connect aggregate is authoritative for the value, never raw-record energy addition.
 */
public final class EnergyPolicy {
  private EnergyPolicy(){}
  public static final int MAX_RECORDS=4000;
  public static final class Window {
    public final LocalDate date;
    public final ZoneId zone;
    public final Instant start,end;
    public final boolean wholeDay;
    private Window(LocalDate d,ZoneId z,Instant s,Instant e,boolean whole){date=d;zone=z;start=s;end=e;wholeDay=whole;}
  }
  public static Window window(LocalDate date,ZoneId zone,Instant now){
    Objects.requireNonNull(date);Objects.requireNonNull(zone);Objects.requireNonNull(now);
    LocalDate today=now.atZone(zone).toLocalDate();
    if(date.isAfter(today)||date.getYear()<1900)throw new IllegalArgumentException("Invalid selected day");
    Instant start=date.atStartOfDay(zone).toInstant();
    Instant next=date.plusDays(1).atStartOfDay(zone).toInstant();
    if(!start.isBefore(next))throw new IllegalArgumentException("Civil date skipped in zone");
    boolean whole=date.isBefore(today);
    Instant end=whole?next:(now.isBefore(next)?now:next);
    if(!start.isBefore(end))throw new IllegalArgumentException("No elapsed time in selected day");
    return new Window(date,zone,start,end,whole);
  }
  public static final class Interval {
    public final Instant start,end;public final String origin;
    public Interval(Instant s,Instant e,String o){
      start=Objects.requireNonNull(s);end=Objects.requireNonNull(e);origin=Objects.requireNonNull(o);
      if(!start.isBefore(end)||origin.trim().isEmpty()||origin.length()>255)throw new IllegalArgumentException("Invalid interval");
    }
  }
  public static final class Proof {
    public final boolean verified;public final Instant through;public final String reason;
    private Proof(boolean v,Instant t,String r){verified=v;through=t;reason=r;}
  }
  /** Strong, deliberately conservative proof. Even complete interval coverage is
   * not proof of physiology or device accuracy. Multiple aggregate origins are
   * not sufficient to establish which source supplied which interval. */
  public static Proof prove(Window w,Set<String> aggregateOrigins,List<Interval> records,boolean allPagesRead){
    Objects.requireNonNull(w);Objects.requireNonNull(aggregateOrigins);Objects.requireNonNull(records);
    if(!allPagesRead||records.size()>MAX_RECORDS)return new Proof(false,w.start,"coverage-scan-incomplete");
    if(aggregateOrigins.size()!=1)return new Proof(false,w.start,"origin-coverage-unverified");
    String sole=aggregateOrigins.iterator().next();
    if(sole==null||sole.trim().isEmpty())return new Proof(false,w.start,"origin-coverage-unverified");
    List<Interval> clipped=new ArrayList<>();
    for(Interval r:records){
      if(r==null)return new Proof(false,w.start,"invalid-interval");
      if(!sole.equals(r.origin))continue;
      Instant s=r.start.isBefore(w.start)?w.start:r.start;
      Instant e=r.end.isAfter(w.end)?w.end:r.end;
      if(s.isBefore(e))clipped.add(new Interval(s,e,sole));
    }
    clipped.sort(Comparator.comparing(r->r.start));
    Instant through=w.start;
    for(Interval r:clipped){
      if(r.start.isAfter(through))break;
      if(r.end.isAfter(through))through=r.end;
      if(through.equals(w.end))return new Proof(true,through,"single-origin-contiguous");
    }
    return new Proof(false,through,clipped.isEmpty()?"no-interval-evidence":"coverage-gap-or-lag");
  }
}
