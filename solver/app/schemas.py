"""Request/response contract shared with the React app (src/Scheduling/solverClient.js).

Times of day are "HH:MM" strings on input and integer minutes since midnight on output.
Weekdays use the JavaScript convention: 0 = Sunday ... 6 = Saturday.
"""

from typing import Literal

from pydantic import BaseModel, Field


class LatLng(BaseModel):
    lat: float
    lng: float


class Blackout(BaseModel):
    """A time the crew may not be on the customer's property.

    weekly: every `weekday` from `start` to `end` ("HH:MM").
    dates:  `start`/`end` are "YYYY-MM-DD" (whole days, inclusive) or "YYYY-MM-DDTHH:MM".
    """

    kind: Literal["weekly", "dates"]
    weekday: int | None = None
    start: str
    end: str


class Job(BaseModel):
    id: str
    customerName: str = ""
    location: LatLng | None = None
    blackouts: list[Blackout] = Field(default_factory=list)
    manHours: float
    recommendedTeamSize: int = 2
    level: int = 1
    mulchColor: str | None = None
    mulchYards: float = 0
    debrisYards: float = 0
    requiresGM: bool = False
    gmMinutes: int = 30
    equipmentIds: list[str] = Field(default_factory=list)
    earliestDate: str | None = None


class Member(BaseModel):
    employeeId: str
    name: str = ""
    role: Literal["lead", "laborer"] = "laborer"
    start: str
    end: str


class Lead(BaseModel):
    id: str
    name: str = ""
    level: int = 1


class Trailer(BaseModel):
    id: str
    name: str = ""
    capacityYards: float


class CrewDay(BaseModel):
    id: str
    date: str
    lead: Lead
    members: list[Member]
    trailer: Trailer


class Equipment(BaseModel):
    id: str
    name: str = ""
    quantity: int = 1
    shareable: bool = False


class Settings(BaseModel):
    yard: LatLng
    loadMinutes: int = 15
    dumpMinutes: int = 15
    avgSpeedMph: float = 30
    roadFactor: float = 1.3
    deliveryThresholdYards: float = 12
    slotMinutes: int = 15
    gmTravelBufferMinutes: int = 15
    maxYardVisitsPerDay: int = 4
    maxLinkMinutes: int = 60
    # Labor rules. Crew members are paid from when the crew leaves the shop until it is back;
    # the lead also clocks in `leadShopMinutes` earlier to get the trucks ready.
    leadShopMinutes: int = 45
    maxDayMinutes: int = 600  # the lead's clock-in to clock-out
    maxDaysPerLead: int = 4
    weeklyTargetHours: float = 40  # soft: hours past this are penalised
    weeklyMaxHours: float = 45  # hard limit per person
    timeLimitSeconds: float = 30
    workers: int = 8


class SolveRequest(BaseModel):
    weekStart: str
    settings: Settings
    jobs: list[Job]
    crewDays: list[CrewDay]
    equipment: list[Equipment] = Field(default_factory=list)


class Stop(BaseModel):
    type: Literal["load", "job", "yard", "dump"]
    start: int
    end: int
    jobId: str | None = None
    color: str | None = None
    yards: float | None = None
    actions: list[str] = Field(default_factory=list)


class Route(BaseModel):
    crewDayId: str
    date: str
    stops: list[Stop]
    driveMinutes: int
    clockIn: int  # the lead arrives at the shop
    depart: int  # the crew leaves the shop
    clockOut: int  # the crew is back at the shop


class Unassigned(BaseModel):
    jobId: str
    reasons: list[str]


class SolveResponse(BaseModel):
    status: str
    objective: float | None
    routes: list[Route]
    unassigned: list[Unassigned]
    metrics: dict
