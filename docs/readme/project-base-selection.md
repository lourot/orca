# Project base selection

**Add a project > Browse folder** offers a default worktree base after registering
Git projects, before opening them. The selected folder's checked-out branch is
suggested; detached checkouts fall back to the detected primary branch. An existing
saved base takes precedence. Search to select another branch, or use **Use Primary**.

**Continue** saves the choices before opening the project. **Skip for now** opens it
without saving pending choices. Closing keeps the registered projects. A failed
save stays visible for retry; successful saves in a multi-project selection remain
saved. Selecting a base does not switch branches or create a worktree.

The step supports local and host-side Browse folder flows, including WSL, and the
workspace composer's Add Project dialog. Clone, create, drag-and-drop, nested imports
and non-Git folders keep their existing flows.
