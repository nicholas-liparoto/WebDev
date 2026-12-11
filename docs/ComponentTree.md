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
    │   │   ├── EmployeeLayout (title bar, WeekPicker, load errors)
    │   │   ├── CrewCapacity
    │   │   └── JobEditor (modal)
    │   └── SchedulePage     "/employee/schedule"
    │       ├── EmployeeLayout (title bar, WeekPicker, load errors)
    │       ├── WeekGrid / DayCalendar
    │       ├── UnassignedTray, CrewHours, IssueList
    │       ├── StopEditor (modal)
    │       └── JobEditor (modal)
    └── Footer (customer pages only)
```
