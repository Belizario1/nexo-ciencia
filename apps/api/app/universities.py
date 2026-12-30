"""Institutional identities used by the catalogue and its bibliographic links."""
from dataclasses import dataclass
import re


@dataclass(frozen=True)
class University:
    label: str
    name: str
    host: str
    handle_prefix: str
    alicia_prefix: str
    alternate_host: str = ""

    @property
    def url(self):
        return f"https://{self.host}/"

    def resolve(self, oai_id: str, alicia_id: str) -> str:
        """Reject cross-institution records, including aliases for the wrong repository."""
        issuer, _, handle = oai_id.rpartition(":")
        hosts = (self.host, self.alternate_host)
        if (not any(issuer == f"oai:{host}" for host in hosts if host)
                or not re.fullmatch(re.escape(self.handle_prefix) + r"/[0-9]+", handle)
                or not re.fullmatch(self.alicia_prefix + r"_[0-9a-f]{32}", alicia_id)):
            raise ValueError("Inconsistent OAI, handle or ALICIA identifier")
        return handle


UNIVERSITIES = {
    "unap": University("UNA Puno", "Universidad Nacional del Altiplano de Puno",
                       "repositorio.unap.edu.pe", "20.500.14082", "RNAP"),
    "unsa": University("UNSA", "Universidad Nacional de San Agustín de Arequipa",
                       "repositorio.unsa.edu.pe", "20.500.12773", "UNSA"),
    "unsaac": University("UNSAAC", "Universidad Nacional de San Antonio Abad del Cusco",
                         "repositorio.unsaac.edu.pe", "20.500.12918", "RUNS"),
    "uni": University("UNI", "Universidad Nacional de Ingeniería",
                      "repositorio.uni.edu.pe", "20.500.14076", "UUNI", "cybertesis.uni.edu.pe"),
    "unmsm": University("UNMSM", "Universidad Nacional Mayor de San Marcos",
                        "cybertesis.unmsm.edu.pe", "20.500.12672", "UNMS"),
    "uncp": University("UNCP", "Universidad Nacional del Centro del Perú",
                       "repositorio.uncp.edu.pe", "20.500.12894", "UNCP"),
    "unt": University("UNT", "Universidad Nacional de Trujillo",
                      "dspace.unitru.edu.pe", "20.500.14414", "UNIT", "repositorio.unitru.edu.pe"),
}
