package org.eattrio.preflight;
import org.junit.Test;
import java.time.*;
import java.util.*;
import static org.junit.Assert.*;
public class EnergyPolicyJUnitTest {
  @Test public void daylightSavingAndFullCoverage() {
    ZoneId zone=ZoneId.of("America/New_York");
    EnergyPolicy.Window w=EnergyPolicy.window(LocalDate.of(2026,3,8),zone,Instant.parse("2026-03-10T00:00:00Z"));
    assertEquals(23,Duration.between(w.start,w.end).toHours());
    assertTrue(EnergyPolicy.prove(w,Set.of("synthetic"),List.of(new EnergyPolicy.Interval(w.start,w.end,"synthetic")),true).verified);
    assertFalse(EnergyPolicy.prove(w,Set.of("synthetic"),List.of(new EnergyPolicy.Interval(w.start.plusSeconds(60),w.end,"synthetic")),true).verified);
  }
}
