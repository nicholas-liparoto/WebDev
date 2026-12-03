# Component Tree

```
App
└── Components (Router)
    ├── Auth                 "/customer"
    ├── AuthRegister         "/customer/register"
    ├── AuthLogin            "/customer/login"
    ├── Home (protected)     "/"
    │   └── CustomerChat
    ├── EmployeeLogin        "/employee/login"
    ├── EmployeeRoute (Employee role) → EmployeeArea → ScheduleProvider
    │   ├── JobsPage         "/employee/jobs"
    │   │   ├── EmployeeLayout, WeekPicker
    │   │   └── CrewCapacity
    │   └── SchedulePage     "/employee/schedule"
    │       ├── EmployeeLayout, WeekPicker
    │       ├── WeekGrid / DayCalendar
    │       ├── UnassignedTray, IssueList
    │       └── StopEditor (modal)
    └── Footer (customer pages only)
```
