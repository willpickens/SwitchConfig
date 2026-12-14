# SwitchConfig

A visual way to define the VLAN layout for a network switch and generate its startup config.

The first version targets the **Netgear M4250** series (AV Line). It runs entirely in the browser: open `index.html`, no server or install needed.

## What it does today

- **Global VLAN profile** shared by every switch: VLAN IDs, names, colors and the Netgear AV profile template for each (Dante, AES67, AVB, Q-SYS, NDI, Video and the rest of the AV UI templates). Presets: *AV over IP*, *Simple AV*, *Mgmt + Guest*.
- **Multiple switches** per project, each with its own model (all 13 M4250 models with their port layouts), sysname, OOB and management IPs, and routed VLAN interfaces.
- **Port map**: a front-panel view of the selected switch, ports laid out like the hardware (odd on top, even below, grouped by port type) and colored by their untagged VLAN, with a stripe showing tagged VLANs. Click, drag or Shift/⌘-click to select ports, then set mode, access/native VLAN and tagged VLANs for all of them at once. Or click a VLAN to "paint" access ports by clicking or dragging across them.
- **Per-port setup**: access / trunk / disabled, native VLAN, tagged VLANs, VLAN 1 participation, descriptions, and PTP / AVB / MTU 1500 extras derived from each VLAN's template (overridable per port).
- **Generated startup config** per switch, including the AV UI comment blocks so the switch's AV UI recognizes the profiles. Download one or all, or copy to the clipboard.
- **Save / load** projects as JSON; work is also kept in the browser's local storage.

Not generated: users, SNMP, HTTP/SSH and NTP settings. Test a generated config on one switch before rolling it out.

## Roadmap

- Import an existing startup config
- Other switch families after the M4250
