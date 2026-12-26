package org.eattrio.preflight

// Android adapter candidate, API-checked against official Health Connect 1.1.0 docs.
// NOT compiled: Android SDK/licences are unavailable in the current environment.
// Deliberately not wired into Phase 1, and never reads/writes user data here.
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.ActiveCaloriesBurnedRecord
import androidx.health.connect.client.records.TotalCaloriesBurnedRecord
import androidx.health.connect.client.request.AggregateRequest
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import kotlinx.coroutines.CancellationException
import org.json.JSONObject
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

class HealthConnectDayReader(private val client: HealthConnectClient) {
    companion object {
        val TOTAL_PERMISSION = HealthPermission.getReadPermission(TotalCaloriesBurnedRecord::class)
        val ACTIVE_PERMISSION = HealthPermission.getReadPermission(ActiveCaloriesBurnedRecord::class)
        val READ_PERMISSIONS = setOf(TOTAL_PERMISSION, ACTIVE_PERMISSION)
    }
    // The Activity must first check SDK status and surface the native permission request.
    // Freeze current zone and instant once at the explicit foreground read.
    suspend fun readSelectedDay(id: String, selectedDate: String, zone: ZoneId = ZoneId.systemDefault(), now: Instant = Instant.now()): JSONObject {
        require(Regex("[A-Za-z0-9_-]{1,80}").matches(id))
        val window = try { EnergyPolicy.window(LocalDate.parse(selectedDate), zone, now) }
            catch (_: Exception) { return unavailable(id, selectedDate, zone, "no-window") }
        try {
            val granted = client.permissionController.getGrantedPermissions()
            if (READ_PERMISSIONS.none { it in granted }) return unavailable(id, selectedDate, zone, "permission-denied")
            val filter = TimeRangeFilter.between(window.start, window.end)
            // Separate aggregate requests so metric contributing origins cannot be conflated.
            val tot = if (TOTAL_PERMISSION in granted)
                client.aggregate(AggregateRequest(metrics = setOf(TotalCaloriesBurnedRecord.ENERGY_TOTAL), timeRangeFilter = filter))
            else null
            val act = if (ACTIVE_PERMISSION in granted)
                client.aggregate(AggregateRequest(metrics = setOf(ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL), timeRangeFilter = filter))
            else null
            val origins = tot?.dataOrigins.orEmpty()
            val total = energy(tot?.get(TotalCaloriesBurnedRecord.ENERGY_TOTAL)?.inKilocalories)
                ?.takeIf { origins.isNotEmpty() && origins.size <= 100 }
            val active = energy(act?.get(ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL)?.inKilocalories)
            if (total == null && active == null) return unavailable(id, selectedDate, zone, "no-data")

            var proof: EnergyPolicy.Proof? = null
            if (total != null && origins.size == 1) {
                // Raw record TIME intervals ONLY to prove coverage; do not sum raw energy.
                // Bound memory/paging, and fail closed on incomplete scans or repeated tokens.
                val intervals = ArrayList<EnergyPolicy.Interval>()
                val seen = HashSet<String>()
                var token: String? = null
                var pages = 0
                var complete = false
                while (pages < 8 && intervals.size < EnergyPolicy.MAX_RECORDS) {
                    val r = client.readRecords(ReadRecordsRequest(
                        recordType = TotalCaloriesBurnedRecord::class,
                        timeRangeFilter = filter,
                        dataOriginFilter = origins,
                        pageSize = 500,
                        pageToken = token
                    ))
                    pages++
                    if (r.records.size > 500 || intervals.size + r.records.size > EnergyPolicy.MAX_RECORDS) break
                    for (rec in r.records) {
                        if (intervals.size >= EnergyPolicy.MAX_RECORDS) break
                        intervals.add(EnergyPolicy.Interval(rec.startTime, rec.endTime, rec.metadata.dataOrigin.packageName))
                    }
                    token = r.pageToken
                    if (token.isNullOrEmpty()) {
                        complete = true
                        break
                    }
                    if (!seen.add(token)) break
                }
                proof = EnergyPolicy.prove(window, origins.map { it.packageName }.toSet(), intervals, complete)
                // Health Connect does not expose an atomic combined aggregate + coverage transaction.
                // Refuse proof if the total/origins changed while reading interval evidence.
                if (proof?.verified == true) {
                    val after = client.aggregate(AggregateRequest(metrics = setOf(TotalCaloriesBurnedRecord.ENERGY_TOTAL), timeRangeFilter = filter))
                    if (after[TotalCaloriesBurnedRecord.ENERGY_TOTAL]?.inKilocalories != total || after.dataOrigins != origins)
                        proof = null
                }

            }
            // Re-check permissions after the operation; revocation never returns stale raw data.
            val stillGranted = client.permissionController.getGrantedPermissions()
            if ((total != null && TOTAL_PERMISSION !in stillGranted) || (active != null && ACTIVE_PERMISSION !in stillGranted))
                return unavailable(id, selectedDate, zone, "permission-denied")
            val readAt = Instant.now()
            if (readAt.isBefore(window.end)) return unavailable(id, selectedDate, zone, "error")
            return common(id, selectedDate, zone, "ready", readAt)
                .put("windowStart", window.start.toString()).put("windowEnd", window.end.toString())
                .put("wholeDay", window.wholeDay)
                .put("totalKcal", total ?: JSONObject.NULL).put("activeKcal", active ?: JSONObject.NULL)
                .put("totalOriginCount", if(total == null) 0 else origins.size)
                .put("coverageProof", total != null && proof?.verified == true)
                .put("through", if(total != null) proof?.through?.toString() ?: JSONObject.NULL else JSONObject.NULL)
        } catch (cancel: CancellationException) {
            throw cancel
        } catch (_: SecurityException) {
            // Could be permission or historical restriction; do not guess from an exception.
            return unavailable(id, selectedDate, zone, "error")
        } catch (_: Exception) {
            return unavailable(id, selectedDate, zone, "error")
        }
    }
    private fun energy(kcal: Double?): Double? = kcal?.takeIf { it.isFinite() && it in 0.0..100000.0 }
    private fun common(id: String, date: String, zone: ZoneId, status: String, observed: Instant) =
        JSONObject().put("version",1).put("id",id).put("method","readSelectedDay").put("status",status)
            .put("date",date).put("zoneId",zone.id).put("readAt",observed.toString())
    private fun unavailable(id: String,date: String,zone: ZoneId,status: String) =
        common(id,date,zone,status,Instant.now())
            .put("windowStart",JSONObject.NULL).put("windowEnd",JSONObject.NULL).put("wholeDay",false)
            .put("totalKcal",JSONObject.NULL).put("activeKcal",JSONObject.NULL)
            .put("totalOriginCount",0).put("coverageProof",false).put("through",JSONObject.NULL)
}
