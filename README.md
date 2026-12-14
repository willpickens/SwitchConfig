# SwitchConfig

A visual way to define the VLAN layout for a network switch and generate its startup config.

The first version targets the **Netgear M4250** series (AV Line). It runs entirely in the browser: open `index.html`, no server or install needed.

## What it does today

- **Global VLAN profile** shared by every switch: VLAN IDs, names, colors and the Netgear AV profile template for each (Dante, AES67, AVB, Q-SYS, NDI, Video and the rest of the AV UI templates). Presets: *AV over IP*, *Simple AV*, *Mgmt + Guest*.
- **Multiple switches** per project, each with its own model (all 13 M4250 models with their port layouts), sysname, OOB and management IPs, and routed VLAN interfaces.
- **Port map**: a front-panel view of the selected switch, ports laid out like the hardware (odd on top, even below, grouped by port type) and colored by their untagged VLAN, with a stripe showing tagged VLANs. Click, drag or Shift/⌘-click to select ports, then set mode, access/native VLAN and tagged VLANs for all of them at once. Or click a VLAN to "paint" access ports by clicking or dragging across them.
- **Per-port setup**: access / trunk / disabled, native VLAN, tagged VLANs, VLAN 1 participation, descriptions, and PTP / AVB / MTU 1500 extras derived from each VLAN's template (overridable per port).
- **Generated startup config** per switch, including the AV UI comment blocks so the switch's AV UI recognizes the profiles. Download one or all, or copy to the clipboard.
- **Checks** before anything leaves the page: invalid, duplicate or overlapping IP addresses, invalid VLAN IDs, and the AV templates' own rules (Avid S6L on VLAN 1 only and alone, DICENTIS and Basalte never on VLAN 1, Poly StudioNet alone on the switch, Allen & Heath and Basalte layer 2 only). Download and copy ask for confirmation while there are errors.
- **Projects** are saved in the browser, several at once, and each tab can have a different one open. Two tabs on the same project stay in sync. Export and import as `.json`; importing opens a new project and never overwrites the current one.
- **Download all switches** as one `.zip`.
- **Import a switch's startup-config** (`.cfg`, several at once) to view and update it: VLANs, AV templates, ports, trunks, addresses and the model are read into the editor, as a new project or added to the current one. Settings SwitchConfig doesn't manage (user accounts, SNMPv3 users, PoE, spanning tree…) are carried over unchanged, so loading the updated file doesn't wipe them. A **Changes from the imported file** view shows exactly which lines the updated config adds or removes.
- **Management access for all switches**: enable or disable SSH (port, idle timeout) and Telnet, and set SNMP v1/v2c communities, trap receivers, location and contact. "Leave unchanged" writes nothing. Commands follow NETGEAR's [M4250 CLI manual](https://docs.enterprise.netgear.com/en/switches/fully-managed-switches/m4250/cli-manual/management-commands): SSH and Telnet are Privileged EXEC commands, so they're written before `configure`. SNMPv3 users aren't set here yet.

Not generated: users, SNMP, HTTP/SSH and NTP settings. Test a generated config on one switch before rolling it out.

## Tests

```bash
node tests/run.mjs
```

No dependencies. The tests load `index.html` in a sandbox, check the fixes and rules above, and compare generated configs against snapshots in `tests/expected/`. One test compares the VLAN and port lines with a real M4250 config made by the switch's own AV UI (`tests/reference/`, with users, passwords and SNMP removed). After an intended change to the output, run `node tests/run.mjs --update` and review the diff. GitHub Actions runs the tests on every push.

## Roadmap

- SNMPv3 users

- Other switch families after the M4250
