# -*- coding: utf-8 -*-
"""Server-side authorization for the VINdesk API.

This module is the single source of truth for *who may call what*. The HTTP
handler asks `required_permission()` for the requested route and then
`allowed(role, permission)`. The browser only mirrors these decisions; it is
never the boundary.

Roles
-----
admin        full control, including users, backups, restore and destructive deletes
manager      all case work, jobs and reports; no user/system administration
agent        all case work and jobs; no reports beyond their own queues
viewer       read-only access to cases, jobs and reports
integration  read cases and read/write jobs (automation accounts)
user         legacy role name, normalised to `agent`
"""

AUTHENTICATED = 'authenticated'

# Human-readable permission labels. `*` means every permission.
PERMISSIONS = {
    'data.read': 'View customers, vehicles, cases, deals and notes',
    'data.write': 'Create and edit customers, cases, deals and notes',
    'jobs.read': 'View the notebook / jobs board',
    'jobs.write': 'Create, edit and delete notebook entries',
    'reports.read': 'View team reports and statistics',
    'audit.read': 'View the full audit trail',
    'settings.read': 'View SLA, storage and policy settings',
    'settings.write': 'Change SLA, storage and policy settings',
    'team.read': 'View the team list',
    'users.manage': 'Add, remove and reset users',
    'system.admin': 'Backups, restore, destructive deletes and bulk migration',
}

ROLE_PERMISSIONS = {
    'admin': {'*'},
    'manager': {
        'data.read', 'data.write', 'jobs.read', 'jobs.write', 'reports.read',
        'audit.read', 'settings.read', 'settings.write', 'team.read',
    },
    'agent': {
        'data.read', 'data.write', 'jobs.read', 'jobs.write', 'reports.read',
        'settings.read', 'team.read',
    },
    'viewer': {'data.read', 'jobs.read', 'reports.read', 'settings.read', 'team.read'},
    'integration': {'data.read', 'jobs.read', 'jobs.write'},
}

ROLE_LABELS = {
    'admin': 'Administrator',
    'manager': 'Manager',
    'agent': 'Agent',
    'viewer': 'Viewer (read-only)',
    'integration': 'Integration',
}

ASSIGNABLE_ROLES = ('admin', 'manager', 'agent', 'viewer', 'integration')

# Routes whose action is system administration regardless of HTTP method.
ADMIN_ROUTES = {
    '/api/auth/add_user', '/api/auth/remove_user', '/api/auth/list_users',
    '/api/auth/admin_reset_pin',
    '/api/backup', '/api/backup/status', '/api/backup/verify',
    '/api/backups', '/api/backups/restore',
    '/api/data/save_all', '/api/migrate',
    '/api/bayesian/reset',
    '/api/case/delete', '/api/customers/delete',
}

# Individual data files whose write permission is stricter than `data.write`.
# Anything not listed here is ordinary case data.
DATA_KEY_PERMISSIONS = {
    'policies': 'system.admin',       # company SOP text
    'team_members': 'users.manage',   # derived from accounts
    'sla_settings': 'settings.write',
    'rates': 'settings.write',
    'queries': 'settings.write',
}


def data_key_permission(key):
    return DATA_KEY_PERMISSIONS.get(key)


def data_key_allowed(role, key):
    need = DATA_KEY_PERMISSIONS.get(key)
    return True if need is None else allowed(role, need)


AUTHENTICATED_ROUTES = {
    '/api/me', '/api/auth/verify', '/api/auth/me', '/api/auth/logout',
    '/api/auth/change_pin',
}


def normalize_role(role):
    """Map stored/legacy role names to the current vocabulary.

    Unknown roles fall back to `viewer` (least privilege), never to an
    editing role.
    """
    value = str(role or '').strip().lower()
    if value in ('', 'user', 'agent'):
        return 'agent'
    if value in ROLE_PERMISSIONS:
        return value
    return 'viewer'


def permissions_for(role):
    role = normalize_role(role)
    perms = ROLE_PERMISSIONS.get(role, set())
    if '*' in perms:
        return sorted(PERMISSIONS)
    return sorted(p for p in perms if p in PERMISSIONS)


def allowed(role, permission):
    if permission in (None, AUTHENTICATED):
        return True
    role = normalize_role(role)
    perms = ROLE_PERMISSIONS.get(role, set())
    return '*' in perms or permission in perms


def required_permission(method, path):
    """Return the permission needed for `method path`.

    Unknown routes fall back to the least surprising pair: reads need
    `data.read`, writes need `data.write`. They never fall open.
    """
    method = (method or 'GET').upper()
    path = path or ''

    if path == '/api/auth/login':
        return None
    if path in AUTHENTICATED_ROUTES or path.startswith('/api/auth/'):
        if path in AUTHENTICATED_ROUTES:
            return AUTHENTICATED
        return 'users.manage'
    if path in ADMIN_ROUTES:
        return 'system.admin'
    if path == '/api/audit/verify':
        return 'audit.read'
    if path.startswith('/api/jobs'):
        return 'jobs.read' if method == 'GET' else 'jobs.write'
    if path.startswith('/api/data/'):
        if path == '/api/data/audit_log' and method == 'GET':
            return 'audit.read'
        return 'data.read' if method == 'GET' else 'data.write'
    if path.startswith('/api/tasks/'):
        if path == '/api/tasks/stats':
            return 'reports.read'
        return 'data.read' if method == 'GET' else 'data.write'
    if path == '/api/storage/analyze':
        return 'data.read'
    if path == '/api/storage/policy':
        return 'settings.read' if method == 'GET' else 'settings.write'
    if path == '/api/policy-rules':
        # Reminder rules carry negotiated rates: managers and admins see them,
        # every writer can ask "what applies to this case?".
        return 'settings.read' if method == 'GET' else 'settings.write'
    if path == '/api/policy-rules/report':
        return 'settings.read'
    if path == '/api/policy-rules/match':
        return 'data.read'
    if path == '/api/policy-rules/used':
        return 'data.write'
    if path == '/api/policies':
        # SOP policies are company-wide: read for the team, edit for admins.
        return 'data.read' if method == 'GET' else 'system.admin'
    if path == '/api/bayesian/merge':
        return 'data.write'
    if path == '/api/playbooks/learn':
        return 'data.write'
    if path in ('/api/stats', '/api/tasks/stats'):
        return 'reports.read'
    if path == '/api/deals':
        return 'data.read' if method == 'GET' else 'data.write'
    if path in ('/api/resolve', '/api/title-codes',
                '/api/playbooks', '/api/tasks/reminders'):
        return 'data.read'
    return 'data.read' if method == 'GET' else 'data.write'
