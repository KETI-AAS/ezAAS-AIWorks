"""커넥터 레지스트리. 새 유형은 Connector 를 구현하고 여기에 등록한다."""
from __future__ import annotations

from ..config import IngestionSettings
from ..schemas import ConnectorType, ConnectorTypeInfo
from .base import Connector
from app.common.errors import SourceAccessError  # noqa: F401  (기존 import 경로 호환)

from .csv import CsvConnector, parse_annotation  # noqa: F401

CONNECTORS: dict[str, type[Connector]] = {
    ConnectorType.CSV.value: CsvConnector,
}


def connector_types() -> list[ConnectorTypeInfo]:
    return [
        ConnectorTypeInfo(type=ConnectorType(k), title=c.title, description=c.description,
                          config_schema=c.config_model.model_json_schema())
        for k, c in CONNECTORS.items()
    ]


def build_connector(connector_type: str, config: dict, settings: IngestionSettings) -> Connector:
    cls = CONNECTORS.get(str(connector_type))
    if not cls:
        raise ValueError(f"지원하지 않는 커넥터 유형: {connector_type}")
    return cls(cls.config_model.model_validate(config), settings)
