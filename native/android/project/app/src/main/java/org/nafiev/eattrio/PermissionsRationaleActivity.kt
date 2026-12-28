package org.nafiev.eattrio

import android.app.Activity
import android.os.Bundle
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView

class PermissionsRationaleActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val pad = (24 * resources.displayMetrics.density).toInt()
        val text = TextView(this).apply {
            text = "EatTrio privacy and Health Connect\n\nEatTrio optionally reads total and active energy for the calendar day you select. It never writes Health Connect records, requests background access, or sends your health data over the internet. Active energy is displayed separately, not counted as total expenditure. Your records remain on this device. You can deny or revoke access in Health Connect at any time. Manual entry remains available. Explicit backup files are under your control.\n\nClose this screen to return."
            textSize = 18f
            setPadding(pad,pad,pad,pad)
        }
        setContentView(ScrollView(this).apply { addView(text) })
    }
}
