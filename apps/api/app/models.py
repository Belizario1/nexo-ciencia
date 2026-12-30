"""Public projection of the academic catalogue."""
from dataclasses import asdict, dataclass
from .universities import UNIVERSITIES


@dataclass(frozen=True)
class Research:
    id: str
    title: str
    authors: list[str]
    year: int | None
    career: str
    keywords: list[str]
    categories: list[str]
    original_url: str
    document_license: str | None
    metadata_license: str | None
    document_type: str | None
    repository_uuid: str | None = None
    repository_link_status: str = "unverifiable"
    school_id: str = ""
    academic_area: str = ""
    university_id: str = "unap"
    alicia_url: str | None = None

    def public(self) -> dict:
        institution = UNIVERSITIES[self.university_id]
        return asdict(self) | {"abstract": None, "abstract_status": "pending_review",
                               "access_status": None, "university": institution.name,
                               "university_label": institution.label}
