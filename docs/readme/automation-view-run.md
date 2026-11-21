# View an automation's session

The Automations list shows a **View run** icon beside the next-run time when a retained run has an accessible agent terminal or conversation. It opens that session directly, including when the automation is paused or **Run ahead of schedule** is absent.

The shortcut chooses the newest accessible session. Newer skipped or failed attempts without a session do not hide an older session. A workspace or saved output snapshot alone does not qualify. Sleeping terminals use the existing wake behavior; a remote host can report that its recorded pane is no longer available.

Session discovery reads history from each listed automation's captured owner, with at most four requests in flight. It follows older history pages only until a session is found. Failed reads show an inline notice with the available recovery action. Refresh retries discovery.

Opening a shortcut uses that row's acquired host and pairing revision, independently of the selected automation. It never runs the automation or changes its schedule.
